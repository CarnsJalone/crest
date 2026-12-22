"""Signing in through an OpenID Connect provider, end to end over HTTP, against a fake provider."""

from collections.abc import Iterator
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient

from crest.auth.oidc.client import OidcClient
from crest.integrations.base import REDACTED
from crest.main import create_app
from crest.services.errors import Invalid
from crest.settings import Settings
from tests.conftest import FakeClock, SignedInClient, make_user, signed_in
from tests.oidc_fake import FakeIdP

V1 = "/api/v1"
ISSUER = "https://idp.example.org"
CALLBACK = "http://testserver/api/v1/auth/oidc/authelia/callback"


def config(**over: Any) -> dict[str, Any]:
    return {"issuer": ISSUER, "client_id": "crest", "client_secret": "s3cret"} | over


class World:
    def __init__(self, admin: SignedInClient, idp: FakeIdP, clock: FakeClock):
        self.admin, self.idp, self.clock = admin, idp, clock

    def provider(self, pid: str = "authelia", **over: Any) -> dict[str, Any]:
        r = self.admin.post(
            f"{V1}/auth/providers", json={"id": pid, "name": "Authelia", "config": config(**over)}
        )
        assert r.status_code == 201, r.text
        return r.json()

    def browser(self) -> TestClient:
        return TestClient(self.admin.app)

    def sign_in(
        self, browser: TestClient | None = None, pid: str = "authelia", next: str | None = None
    ):
        b = browser or self.browser()
        r = b.get(
            f"{V1}/auth/oidc/{pid}/start",
            params={"next": next} if next else {},
            follow_redirects=False,
        )
        assert r.status_code == 302, r.text
        if urlsplit(r.headers["location"]).netloc != "idp.example.org":
            return r  # crest refused before leaving
        return b.get(self.idp.authorize(r.headers["location"]), follow_redirects=False)


@pytest.fixture
def world(settings: Settings, clock: FakeClock) -> Iterator[World]:
    app = create_app(settings)
    app.state.clock = clock
    idp = FakeIdP(clock)
    app.state.oidc = OidcClient(idp, clock)
    with SignedInClient(app) as admin:
        yield World(admin, idp, clock)


def ok(r) -> None:
    assert r.status_code == 302, r.text
    assert not r.headers["location"].startswith("/login"), r.headers["location"]
    assert "crest_session=" in r.headers.get("set-cookie", "")


def refused(r, reason: str) -> None:
    assert r.status_code == 302
    assert r.headers["location"] == f"/login?error={reason}", r.headers["location"]
    assert "crest_session=" not in r.headers.get("set-cookie", "")


def me(w: World, b: TestClient) -> dict[str, Any]:
    r = b.get(f"{V1}/auth/me")
    assert r.status_code == 200, r.text
    return r.json()


# ---- the happy path ---------------------------------------------------------------------------


def test_a_first_sign_in_makes_an_account_and_signs_in(world: World) -> None:
    world.provider()
    b = world.browser()
    r = world.sign_in(b, next="/s/abc")
    ok(r)
    assert r.headers["location"] == "/s/abc"
    who = me(world, b)
    assert (who["username"], who["display_name"], who["role"]) == ("ada", "Ada Byron", "member")
    assert who["email"] == "ada@example.org" and who["has_password"] is False
    assert [(i["provider_id"], i["provider_name"]) for i in who["identities"]] == [
        ("authelia", "Authelia")
    ]
    ok(world.sign_in())  # again, from another browser: the same account
    users = [u["username"] for u in world.admin.get(f"{V1}/users").json()]
    assert users.count("ada") == 1


def test_the_request_to_the_provider_carries_everything_it_should(world: World) -> None:
    world.provider()
    ok(world.sign_in())
    q = world.idp.last_request
    assert q["redirect_uri"] == CALLBACK and q["client_id"] == "crest"
    assert q["scope"] == "openid profile email groups"
    assert len(q["state"]) >= 32 and len(q["nonce"]) >= 32 and len(q["code_challenge"]) >= 43


def test_the_redirect_address_uses_the_public_url_when_set(settings: Settings, clock) -> None:
    app = create_app(settings.model_copy(update={"public_url": "https://crest.example.org"}))
    app.state.clock = clock
    idp = FakeIdP(clock)
    app.state.oidc = OidcClient(idp, clock)
    with SignedInClient(app) as admin:
        w = World(admin, idp, clock)
        out = w.provider()
        assert out["redirect_uri"] == "https://crest.example.org/api/v1/auth/oidc/authelia/callback"
        r = w.browser().get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
        sent = parse_qs(urlsplit(r.headers["location"]).query)["redirect_uri"][0]
        assert sent == "https://crest.example.org/api/v1/auth/oidc/authelia/callback"


@pytest.mark.parametrize("method", ["client_secret_basic", "client_secret_post", "none"])
def test_every_way_of_proving_who_crest_is_works(world: World, method: str) -> None:
    world.idp.auth_method = method
    world.provider(token_auth_method=method, client_secret=None if method == "none" else "s3cret")
    ok(world.sign_in())


def test_a_wrong_client_secret_is_refused_by_the_provider(world: World) -> None:
    world.provider(client_secret="wrong")
    refused(world.sign_in(), "provider")


def test_the_pkce_verifier_is_really_checked(world: World) -> None:
    world.provider()
    b = world.browser()
    r = b.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    back = world.idp.authorize(r.headers["location"])
    for grant in world.idp.codes.values():
        grant["challenge"] = "someone-elses-challenge"
    refused(b.get(back, follow_redirects=False), "provider")


# ---- the state cookie and one-time flows -----------------------------------------------------


def test_a_callback_without_the_cookie_is_refused(world: World) -> None:
    world.provider()
    r = world.browser().get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    back = world.idp.authorize(r.headers["location"])
    refused(world.browser().get(back, follow_redirects=False), "invalid")  # another browser


def test_a_callback_with_someone_elses_state_is_refused(world: World) -> None:
    world.provider()
    a, b = world.browser(), world.browser()
    a.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)  # a has a cookie
    rb = b.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    back = world.idp.authorize(rb.headers["location"])  # b's state, a's cookie
    refused(a.get(back, follow_redirects=False), "invalid")


def test_a_flow_can_only_be_finished_once(world: World) -> None:
    world.provider()
    b = world.browser()
    r = b.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    back = world.idp.authorize(r.headers["location"])
    ok(b.get(back, follow_redirects=False))
    b.cookies.delete("crest_session")
    refused(b.get(back, follow_redirects=False), "invalid")


def test_a_flow_expires(world: World) -> None:
    world.provider()
    b = world.browser()
    r = b.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    back = world.idp.authorize(r.headers["location"])
    world.clock.advance(minutes=11)
    refused(b.get(back, follow_redirects=False), "invalid")


def test_the_provider_saying_no_is_a_refusal_not_a_crash(world: World) -> None:
    world.provider()
    b = world.browser()
    r = b.get(f"{V1}/auth/oidc/authelia/start", follow_redirects=False)
    state = parse_qs(urlsplit(r.headers["location"]).query)["state"][0]
    back = f"{CALLBACK}?error=access_denied&state={state}"
    refused(b.get(back, follow_redirects=False), "provider")


def test_an_unknown_or_switched_off_provider_never_leaves_crest(world: World) -> None:
    refused(world.sign_in(pid="nope"), "not_found")
    world.provider()
    world.admin.patch(f"{V1}/auth/providers/authelia", json={"enabled": False})
    refused(world.sign_in(), "not_found")


# ---- the ID token is checked every way --------------------------------------------------------


def _past(w: World) -> int:
    return int(w.clock().timestamp()) - 3600


def _future(w: World) -> int:
    return int(w.clock().timestamp()) + 3600


@pytest.mark.parametrize(
    "tweak",
    [
        pytest.param(
            lambda w: setattr(w.idp, "token_overrides", {"iss": "https://evil"}), id="iss"
        ),
        pytest.param(
            lambda w: setattr(w.idp, "token_overrides", {"aud": "someone-else"}), id="aud"
        ),
        pytest.param(
            lambda w: setattr(w.idp, "token_overrides", {"aud": ["crest", "other"]}), id="no-azp"
        ),
        pytest.param(
            lambda w: setattr(w.idp, "token_overrides", {"aud": "crest", "azp": "other"}), id="azp"
        ),
        pytest.param(lambda w: setattr(w.idp, "token_overrides", {"exp": _past(w)}), id="expired"),
        pytest.param(lambda w: setattr(w.idp, "token_overrides", {"iat": _future(w)}), id="future"),
        pytest.param(lambda w: setattr(w.idp, "token_overrides", {"nonce": "other"}), id="nonce"),
        pytest.param(lambda w: setattr(w.idp, "drop_claims", {"nonce"}), id="no-nonce"),
        pytest.param(lambda w: setattr(w.idp, "drop_claims", {"sub"}), id="no-sub"),
        pytest.param(lambda w: setattr(w.idp, "signing", 1), id="unknown-key"),
        pytest.param(lambda w: setattr(w.idp, "alg", "none"), id="alg-none"),
        pytest.param(lambda w: setattr(w.idp, "alg", "HS256"), id="alg-hs256"),
    ],
)
def test_a_bad_id_token_never_signs_anyone_in(world: World, tweak) -> None:
    world.provider()
    tweak(world)
    refused(world.sign_in(), "invalid")
    assert [u["username"] for u in world.admin.get(f"{V1}/users").json()] == ["sam"]


def test_the_userinfo_must_be_about_the_same_person(world: World) -> None:
    world.provider()
    world.idp.userinfo_claims = {"sub": "somebody-else", "groups": ["crest-users"]}
    refused(world.sign_in(), "invalid")


def test_claims_that_only_the_userinfo_has_are_used(world: World) -> None:
    world.provider(allowed_groups=["crest-users"])
    world.idp.drop_claims = {"groups"}
    world.idp.userinfo_claims = {"sub": "u-1", "groups": ["crest-users"]}
    ok(world.sign_in())


def test_rotated_signing_keys_are_picked_up(world: World) -> None:
    world.provider()
    ok(world.sign_in())  # the key set is now cached
    world.idp.signing, world.idp.published = 1, [0, 1]
    ok(world.sign_in())


def test_the_discovery_issuer_must_match_exactly(world: World) -> None:
    world.provider()
    world.idp.discovery_issuer = ISSUER + "/"
    refused(world.sign_in(), "provider")
    found = world.admin.post(f"{V1}/auth/providers/discover", json={"issuer": ISSUER}).json()
    assert found["ok"] is False and "exactly" in found["error"]


def test_the_providers_own_error_text_is_never_shown_or_kept(world: World) -> None:
    world.provider()
    world.idp.refuse_token = "invalid_grant"
    r = world.sign_in()
    refused(r, "provider")
    assert "secret detail" not in r.text and "secret detail" not in str(world.idp.calls)


# ---- groups -----------------------------------------------------------------------------------


def test_only_allowed_groups_may_sign_in(world: World) -> None:
    world.provider(allowed_groups=["family"])
    refused(world.sign_in(), "not_allowed")
    world.idp.claims["groups"] = ["family", "x"]
    ok(world.sign_in())


def test_groups_may_be_one_string_or_a_nested_claim(world: World) -> None:
    world.provider(allowed_groups=["family"])
    world.idp.claims["groups"] = "family"
    ok(world.sign_in())
    world.admin.patch(
        f"{V1}/auth/providers/authelia",
        json={"config": config(allowed_groups=["family"], groups_claim="realm_access.roles")},
    )
    world.idp.claims.update(sub="u-2", preferred_username="bo", groups=[])
    world.idp.claims["realm_access"] = {"roles": ["family"]}
    ok(world.sign_in())


def test_groups_need_a_claim_to_read_them_from(world: World) -> None:
    r = world.admin.post(
        f"{V1}/auth/providers",
        json={"id": "x", "name": "X", "config": config(groups_claim=None, allowed_groups=["a"])},
    )
    assert r.status_code == 422 and "groups_claim" in r.json()["detail"]


# ---- which account is this? -------------------------------------------------------------------


def test_signing_in_again_finds_the_same_account_even_if_the_name_changed(world: World) -> None:
    world.provider()
    ok(world.sign_in())
    world.idp.claims.update(preferred_username="ada-renamed", name="Someone Else")
    b = world.browser()
    ok(world.sign_in(b))
    who = me(world, b)
    assert (who["username"], who["display_name"]) == ("ada", "Ada Byron")  # the person's edits win


def test_a_name_taken_by_a_password_account_is_never_taken_over(world: World) -> None:
    world.provider()
    world.admin.post(
        f"{V1}/users", json={"username": "ada", "password": "correct horse", "role": "admin"}
    )
    refused(world.sign_in(), "username_taken")


def test_an_account_an_admin_made_for_them_is_linked_on_first_sign_in(world: World) -> None:
    world.provider()
    world.admin.post(f"{V1}/users", json={"username": "ada", "role": "admin"})  # no password
    b = world.browser()
    ok(world.sign_in(b))
    who = me(world, b)
    assert who["role"] == "admin" and len(who["identities"]) == 1  # the admin's choice stands
    assert len([u for u in world.admin.get(f"{V1}/users").json() if u["username"] == "ada"]) == 1


def test_an_invited_account_is_not_up_for_grabs_once_it_has_a_provider(world: World) -> None:
    world.provider()
    world.provider("other")
    ok(world.sign_in())  # ada, via authelia
    world.idp.claims.update(sub="u-2")  # a different person at the other provider, same name
    refused(world.sign_in(pid="other"), "username_taken")


def test_email_linking_needs_the_option_and_a_verified_unique_email(world: World) -> None:
    world.admin.post(
        f"{V1}/users",
        json={"username": "ada-old", "password": "correct horse", "email": "ada@example.org"},
    )
    world.provider()  # linking is off by default
    ok(world.sign_in())
    assert [u["username"] for u in world.admin.get(f"{V1}/users").json()].count("ada") == 1

    world.idp.claims.update(sub="u-2", preferred_username="bo", email="ada@example.org")
    world.admin.patch(f"{V1}/auth/providers/authelia", json={"config": config(link_by_email=True)})
    world.idp.claims["email_verified"] = False
    b = world.browser()
    ok(world.sign_in(b))
    assert me(world, b)["username"] == "bo"  # unverified: never linked

    world.idp.claims.update(sub="u-3", preferred_username="cy", email_verified=True)
    # two accounts now share that email (ada-old and ada): ambiguous, so not linked
    c = world.browser()
    ok(world.sign_in(c))
    assert me(world, c)["username"] == "cy"

    world.admin.post(
        f"{V1}/users",
        json={"username": "uni", "password": "correct horse", "email": "u@example.org"},
    )
    world.idp.claims.update(sub="u-4", preferred_username="dee", email="u@example.org")
    d = world.browser()
    ok(world.sign_in(d))
    assert me(world, d)["username"] == "uni"  # verified, unique, opted in: linked


def test_no_account_when_sign_up_is_off(world: World) -> None:
    world.provider(auto_register=False)
    refused(world.sign_in(), "no_account")
    world.admin.post(f"{V1}/users", json={"username": "ada"})
    ok(world.sign_in())  # an invited account still works


def test_a_provider_that_gives_no_usable_username(world: World) -> None:
    world.provider()
    world.idp.claims.update(preferred_username="???", email="x")
    refused(world.sign_in(), "no_account")


def test_the_username_is_cleaned_up(world: World) -> None:
    world.provider()
    world.idp.claims.update(preferred_username="Ada B.Lovelace!")
    b = world.browser()
    ok(world.sign_in(b))
    assert me(world, b)["username"] == "ada-b.lovelace"


def test_a_turned_off_account_cannot_sign_in(world: World) -> None:
    world.provider()
    ok(world.sign_in())
    ada = next(u for u in world.admin.get(f"{V1}/users").json() if u["username"] == "ada")
    world.admin.patch(f"{V1}/users/{ada['id']}", json={"disabled": True})
    refused(world.sign_in(), "account_disabled")


# ---- roles from groups ------------------------------------------------------------------------


def test_admin_groups_decide_the_role_at_every_sign_in(world: World) -> None:
    world.provider(admin_groups=["crest-admins"])
    world.idp.claims["groups"] = ["crest-admins"]
    b = world.browser()
    ok(world.sign_in(b))
    assert me(world, b)["role"] == "admin"  # made an admin when the account was made
    world.idp.claims["groups"] = []
    ok(world.sign_in(b))
    assert me(world, b)["role"] == "member"  # sam is still an admin, so the demotion happens
    world.idp.claims["groups"] = ["crest-admins"]
    ok(world.sign_in(b))
    assert me(world, b)["role"] == "admin"


def test_the_last_admin_is_never_demoted_by_a_group(world: World) -> None:
    world.provider(admin_groups=["crest-admins"])
    world.idp.claims["groups"] = ["crest-admins"]
    b = world.browser()
    ok(world.sign_in(b))
    sam = next(u for u in world.admin.get(f"{V1}/users").json() if u["username"] == "sam")
    assert b.patch(f"{V1}/users/{sam['id']}", json={"disabled": True}).status_code == 200
    world.idp.claims["groups"] = []
    ok(world.sign_in(b))
    assert me(world, b)["role"] == "admin"


# ---- connecting and disconnecting ------------------------------------------------------------


def test_a_signed_in_person_can_connect_a_provider(world: World) -> None:
    world.provider()
    member = make_user(world.admin, "jo")
    r = member.get(
        f"{V1}/auth/oidc/authelia/link",
        params={"next": "/settings/account"},
        follow_redirects=False,
    )
    back = world.idp.authorize(r.headers["location"])
    done = member.get(back, follow_redirects=False)
    assert done.status_code == 302
    assert done.headers["location"] == "/settings/account?connected=authelia"
    who = me(world, member)
    assert who["username"] == "jo" and len(who["identities"]) == 1
    # And now the provider signs them in as jo, not as a new account.
    b = world.browser()
    ok(world.sign_in(b))
    assert me(world, b)["username"] == "jo"


def test_an_account_at_the_provider_connects_to_one_person_only(world: World) -> None:
    world.provider()
    ok(world.sign_in())  # ada is now u-1
    member = make_user(world.admin, "jo")
    r = member.get(f"{V1}/auth/oidc/authelia/link", follow_redirects=False)
    done = member.get(world.idp.authorize(r.headers["location"]), follow_redirects=False)
    assert done.headers["location"].startswith("/settings/account?error=")
    assert me(world, member)["identities"] == []


def test_a_connection_can_be_removed_unless_it_is_the_only_way_in(world: World) -> None:
    world.provider()
    b = world.browser()
    ok(world.sign_in(b))
    ident = me(world, b)["identities"][0]
    assert b.delete(f"{V1}/auth/me/identities/{ident['id']}").status_code == 422  # no password yet
    b.post(f"{V1}/auth/me/password", json={"new": "a fine password"})
    assert b.delete(f"{V1}/auth/me/identities/{ident['id']}").status_code == 204
    assert me(world, b)["identities"] == []


# ---- the sign-in page and the password switch --------------------------------------------------


def test_the_sign_in_page_lists_the_providers(world: World) -> None:
    world.provider(button_label="Continue with Authelia")
    world.provider("off")
    world.admin.patch(f"{V1}/auth/providers/off", json={"enabled": False})
    status = world.browser().get(f"{V1}/auth/status").json()
    assert status["providers"] == [
        {"id": "authelia", "name": "Authelia", "button_label": "Continue with Authelia"}
    ]
    world.admin.patch(f"{V1}/auth/providers/authelia", json={"config": config()})
    assert world.browser().get(f"{V1}/auth/status").json()["providers"][0]["button_label"] == (
        "Sign in with Authelia"
    )


def test_password_sign_in_can_be_turned_off_once_you_can_use_a_provider(world: World) -> None:
    world.provider()
    r = world.admin.patch(f"{V1}/auth/settings", json={"local_login": False})
    assert r.status_code == 422 and "lock yourself out" in r.json()["detail"]
    r = world.admin.get(f"{V1}/auth/oidc/authelia/link", follow_redirects=False)
    world.admin.get(world.idp.authorize(r.headers["location"]), follow_redirects=False)
    assert world.admin.patch(f"{V1}/auth/settings", json={"local_login": False}).status_code == 200
    assert world.browser().get(f"{V1}/auth/status").json()["local_login"] is False
    jo = world.browser()
    world.admin.post(f"{V1}/users", json={"username": "jo", "password": "correct horse"})
    r = jo.post(f"{V1}/auth/login", json={"username": "jo", "password": "correct horse"})
    assert r.status_code == 403 and r.json()["code"] == "local_login_off"
    # Removing the last provider hands password sign-in back, so no one is locked out.
    assert world.admin.delete(f"{V1}/auth/providers/authelia").status_code == 204
    assert world.admin.get(f"{V1}/auth/settings").json() == {"local_login": True}
    assert (
        jo.post(
            f"{V1}/auth/login", json={"username": "jo", "password": "correct horse"}
        ).status_code
        == 200
    )


# ---- signing out of the provider too ----------------------------------------------------------


def test_logout_can_send_the_browser_on_to_the_provider(world: World) -> None:
    world.provider(end_provider_session=True)
    b = world.browser()
    ok(world.sign_in(b))
    out = b.post(f"{V1}/auth/logout").json()["redirect"]
    q = parse_qs(urlsplit(out).query)
    assert out.startswith("https://idp.example.org/logout?")
    assert q["post_logout_redirect_uri"] == ["http://testserver/login"] and q["client_id"] == [
        "crest"
    ]
    assert q["id_token_hint"][0].count(".") == 2  # a real ID token
    assert b.get(f"{V1}/auth/me").status_code == 401


def test_logout_stays_home_when_the_provider_is_not_asked(world: World) -> None:
    world.provider()  # end_provider_session is off
    b = world.browser()
    ok(world.sign_in(b))
    assert b.post(f"{V1}/auth/logout").json() == {"redirect": None}
    # And an ID token is not even kept.
    c = world.browser()
    ok(world.sign_in(c))
    with c.app.state.session_factory() as db:  # type: ignore[attr-defined]
        from crest.models.auth_session import AuthSession

        assert {s.id_token for s in db.query(AuthSession)} == {None}


# ---- managing providers -----------------------------------------------------------------------


def test_the_secret_is_never_returned_and_is_kept_on_update(world: World) -> None:
    made = world.provider()
    assert made["config"]["client_secret"] == REDACTED
    assert "s3cret" not in world.admin.get(f"{V1}/auth/providers").text
    r = world.admin.patch(
        f"{V1}/auth/providers/authelia",
        json={"config": config(client_secret=REDACTED, scopes=["openid", "email"])},
    )
    assert r.status_code == 200 and r.json()["config"]["scopes"] == ["openid", "email"]
    ok(world.sign_in())  # the saved secret still works


@pytest.mark.parametrize(
    ("over", "needle"),
    [
        ({"issuer": "http://auth.example.org"}, "https"),
        ({"issuer": "ftp://auth.example.org"}, "issuer"),
        ({"client_secret": None}, "client_secret"),
        ({"scopes": ["profile"]}, "openid"),
        ({"bogus": 1}, "bogus"),
    ],
)
def test_bad_provider_settings_are_refused(world: World, over: dict, needle: str) -> None:
    r = world.admin.post(
        f"{V1}/auth/providers", json={"id": "x", "name": "X", "config": config(**over)}
    )
    assert r.status_code == 422 and needle in r.json()["detail"]


def test_provider_ids_are_slugs_and_unique(world: World) -> None:
    world.provider()
    for pid in ("Bad Id", "-x", "a" * 33):
        r = world.admin.post(
            f"{V1}/auth/providers", json={"id": pid, "name": "X", "config": config()}
        )
        assert r.status_code == 422
    r = world.admin.post(
        f"{V1}/auth/providers", json={"id": "authelia", "name": "X", "config": config()}
    )
    assert r.status_code == 422


def test_local_issuers_may_use_plain_http(world: World) -> None:
    r = world.admin.post(
        f"{V1}/auth/providers",
        json={"id": "dev", "name": "Dev", "config": config(issuer="http://localhost:9000/realm")},
    )
    assert r.status_code == 201


def test_a_provider_can_be_tested_and_says_what_is_wrong(world: World) -> None:
    world.provider()
    assert world.admin.post(f"{V1}/auth/providers/authelia/test").json() == {
        "ok": True,
        "error": None,
    }
    world.idp.discovery_issuer = "https://other.example.org"
    r = world.admin.post(f"{V1}/auth/providers/authelia/test").json()
    assert r["ok"] is False and "issuer" in r["error"]
    assert world.admin.get(f"{V1}/auth/providers/authelia").json()["last_error"]


def test_discover_reports_what_the_provider_offers(world: World) -> None:
    found = world.admin.post(f"{V1}/auth/providers/discover", json={"issuer": ISSUER}).json()
    assert found["ok"] is True and found["pkce_s256"] is True
    assert found["token_endpoint"] == "https://idp.example.org/token"
    assert "groups" in found["scopes_supported"]
    bad = world.admin.post(f"{V1}/auth/providers/discover", json={"issuer": "http://x.example"})
    assert bad.json()["ok"] is False


def test_linked_people_are_counted_before_a_delete(world: World) -> None:
    world.provider()
    ok(world.sign_in())
    assert world.admin.get(f"{V1}/auth/providers/authelia").json()["linked_users"] == 1
    assert world.admin.delete(f"{V1}/auth/providers/authelia").status_code == 204
    ada = next(u for u in world.admin.get(f"{V1}/users").json() if u["username"] == "ada")
    assert ada["sign_in_methods"] == []  # kept, but cannot sign in until an admin sets a password


# ---- the provider defined by the environment ---------------------------------------------------


def env_settings(settings: Settings, **over: Any) -> Settings:
    return settings.model_copy(
        update={
            "oidc_issuer": ISSUER,
            "oidc_client_id": "crest",
            "oidc_client_secret": "s3cret",
            "oidc_id": "authelia",
            "oidc_name": "Authelia",
            **over,
        }
    )


def test_the_environment_can_define_a_locked_provider(settings: Settings, clock: FakeClock) -> None:
    cfg = env_settings(
        settings, oidc_admin_groups="crest-admins, ops", oidc_allowed_groups="crest-users"
    )
    idp = FakeIdP(clock)

    def boot(s: Settings):
        app = create_app(s)
        app.state.clock = clock
        app.state.oidc = OidcClient(idp, clock)
        return SignedInClient(app)

    with boot(cfg) as admin:
        [p] = admin.get(f"{V1}/auth/providers").json()
        assert (p["id"], p["origin"], p["enabled"]) == ("authelia", "env", True)
        assert p["config"]["admin_groups"] == ["crest-admins", "ops"]
        assert p["config"]["client_secret"] == REDACTED
        for r in (
            admin.patch(f"{V1}/auth/providers/authelia", json={"enabled": False}),
            admin.delete(f"{V1}/auth/providers/authelia"),
        ):
            assert r.status_code == 409 and r.json()["code"] == "read_only"
        w = World(admin, idp, clock)
        ok(w.sign_in())
    with boot(settings) as admin:  # the variables are gone: switched off, not deleted
        [p] = admin.get(f"{V1}/auth/providers").json()
        assert p["enabled"] is False and p["origin"] == "env"
        assert admin.get(f"{V1}/auth/status").json()["providers"] == []
    with boot(cfg) as admin:  # and back on
        assert admin.get(f"{V1}/auth/providers").json()[0]["enabled"] is True


def test_a_half_set_or_bad_environment_provider_stops_the_start(settings: Settings) -> None:
    with pytest.raises(ValueError, match="set together"):
        Settings(_env_file=None, oidc_issuer=ISSUER)  # type: ignore[call-arg]
    bad = env_settings(settings, oidc_issuer="http://auth.example.org")
    with pytest.raises(Invalid, match="https"), SignedInClient(create_app(bad)):
        pass


def test_an_environment_id_cannot_hijack_a_provider_made_in_the_app(
    settings: Settings, clock: FakeClock
) -> None:
    app = create_app(settings)
    app.state.clock = clock
    with SignedInClient(app) as admin:
        World(admin, FakeIdP(clock), clock).provider()
    with (
        pytest.raises(Exception, match="already used"),
        SignedInClient(create_app(env_settings(settings))),
    ):
        pass


def test_the_account_page_flow_is_reachable_only_when_signed_in(world: World) -> None:
    world.provider()
    r = world.browser().get(f"{V1}/auth/oidc/authelia/link", follow_redirects=False)
    assert r.status_code == 401
    signed_in(world.browser())  # (sam can sign in with a password: nothing changed)
