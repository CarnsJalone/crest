"""Who may call what. The table below is the contract: a route that is not in it fails the test,
so adding one forces a decision about who may use it."""

import re
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from api.conftest import SignedInClient, make_user, signed_in
from crest.main import create_app
from crest.settings import Settings
from crest.web.cookies import safe_next

V1 = "/api/v1"

PUBLIC = {
    ("GET", "/auth/oidc/{provider_id}/start"),
    ("GET", "/auth/oidc/{provider_id}/callback"),
    ("GET", "/auth/status"),
    ("POST", "/auth/setup"),
    ("POST", "/auth/login"),
}
ADMIN = {
    ("GET", "/auth/settings"),
    ("PATCH", "/auth/settings"),
    ("GET", "/auth/providers"),
    ("POST", "/auth/providers"),
    ("POST", "/auth/providers/discover"),
    ("GET", "/auth/providers/{provider_id}"),
    ("PATCH", "/auth/providers/{provider_id}"),
    ("DELETE", "/auth/providers/{provider_id}"),
    ("POST", "/auth/providers/{provider_id}/test"),
    ("GET", "/config/schema/{kind}"),
    ("POST", "/config/validate"),
    ("GET", "/shape"),
    ("POST", "/shape/preview"),
    ("GET", "/shape/export"),
    ("GET", "/shape/export.zip"),
    ("POST", "/shape/links"),
    ("DELETE", "/shape/links"),
    ("POST", "/shape/{kind}/order"),
    ("POST", "/shape/{kind}"),
    ("PUT", "/shape/{kind}/{item_id}"),
    ("DELETE", "/shape/{kind}/{item_id}"),
    ("GET", "/users"),
    ("POST", "/users"),
    ("GET", "/users/{user_id}"),
    ("PATCH", "/users/{user_id}"),
    ("DELETE", "/users/{user_id}"),
    ("POST", "/users/{user_id}/password"),
    ("POST", "/users/{user_id}/sign-out"),
}
MEMBER = {
    ("GET", "/auth/oidc/{provider_id}/link"),
    ("GET", "/auth/me"),
    ("PATCH", "/auth/me"),
    ("POST", "/auth/me/password"),
    ("GET", "/auth/me/sessions"),
    ("POST", "/auth/me/sessions/sign-out-others"),
    ("DELETE", "/auth/me/sessions/{session_id}"),
    ("DELETE", "/auth/me/identities/{identity_id}"),
    ("POST", "/auth/logout"),
    ("GET", "/profile"),
    ("GET", "/greeting"),
    ("GET", "/swells"),
    ("GET", "/swells/{swell_id}"),
    ("GET", "/swells/{swell_id}/random"),
    ("GET", "/breaks/{break_id}"),
    ("GET", "/principles"),
    ("GET", "/support"),
    ("PATCH", "/support"),
    ("POST", "/support/contacts"),
    ("PATCH", "/support/contacts/{contact_id}"),
    ("DELETE", "/support/contacts/{contact_id}"),
    ("GET", "/deployment"),
    ("GET", "/notes"),
    ("PATCH", "/notes/{note_id}"),
    ("DELETE", "/notes/{note_id}"),
    ("GET", "/swells/{swell_id}/notes"),
    ("GET", "/sessions/{session_id}/note"),
    ("PUT", "/sessions/{session_id}/note"),
    ("GET", "/integrations/catalog"),
    ("GET", "/integrations"),
    ("POST", "/integrations"),
    ("GET", "/integrations/{integration_id}"),
    ("PATCH", "/integrations/{integration_id}"),
    ("DELETE", "/integrations/{integration_id}"),
    ("POST", "/integrations/{integration_id}/test"),
    ("GET", "/push/config"),
    ("GET", "/push/subscriptions"),
    ("POST", "/push/subscriptions"),
    ("DELETE", "/push/subscriptions/{sub_id}"),
    ("POST", "/push/subscriptions/{sub_id}/test"),
    ("POST", "/sessions"),
    ("GET", "/sessions"),
    ("GET", "/sessions/open"),
    ("GET", "/sessions/{session_id}"),
    ("PATCH", "/sessions/{session_id}"),
    ("POST", "/sessions/{session_id}/events"),
    ("POST", "/sessions/{session_id}/breaks/{break_id}/start"),
    ("POST", "/sessions/{session_id}/breaks/active/extend"),
    ("POST", "/sessions/{session_id}/breaks/active/finish"),
    ("POST", "/sessions/{session_id}/still-riding"),
    ("POST", "/sessions/{session_id}/capsize"),
    ("POST", "/sessions/{session_id}/breaks/active/swap"),
    ("POST", "/capsize"),
    ("POST", "/sessions/{session_id}/slip"),
    ("POST", "/slips"),
    ("GET", "/check-backs/pending"),
    ("POST", "/check-backs/{check_back_id}/seen"),
    ("POST", "/check-backs/{check_back_id}/snooze"),
    ("GET", "/reports/overview"),
    ("GET", "/reports/days"),
    ("GET", "/reports/helps"),
    ("GET", "/reports/patterns"),
    ("GET", "/reports/settings"),
    ("PATCH", "/reports/settings"),
    ("GET", "/plans/next"),
    ("PUT", "/plans/next"),
    ("DELETE", "/plans/next"),
    ("POST", "/plans/{plan_id}/seen"),
    ("POST", "/plans/{plan_id}/calm"),
    ("POST", "/plans/{plan_id}/start"),
    *(
        ("GET", f"/stats/{s}")
        for s in ("summary", "trend", "outcomes", "heatmap", "hourly", "crest", "swells", "breaks")
    ),
}


@pytest.fixture
def app_client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings)) as c:
        yield c


def real_routes(c: TestClient) -> set[tuple[str, str]]:
    found = set()
    for path, methods in c.get("/api/openapi.json").json()["paths"].items():
        if path.startswith(V1 + "/"):
            found |= {(m.upper(), path.removeprefix(V1)) for m in methods}
    return found


def url(path: str) -> str:
    return V1 + re.sub(r"\{[^}]+\}", "x", path)


def test_every_route_is_in_the_table(app_client: TestClient) -> None:
    listed = PUBLIC | MEMBER | ADMIN
    assert not (PUBLIC & MEMBER or PUBLIC & ADMIN or MEMBER & ADMIN), "a route has two levels"
    assert real_routes(app_client) == listed, (
        "a route is missing from (or extra in) the access table in test/api/test_access.py"
    )


def call(c: TestClient, method: str, path: str):
    return c.request(method, url(path), json={}, follow_redirects=False)


def test_anonymous_gets_401_everywhere_but_the_public_routes(app_client: TestClient) -> None:
    for method, path in sorted(MEMBER | ADMIN):
        r = call(app_client, method, path)
        assert r.status_code == 401, (method, path, r.status_code)
        assert r.json()["code"] == "unauthenticated"


def test_a_garbage_cookie_is_just_anonymous(app_client: TestClient) -> None:
    app_client.cookies.set("crest_session", "not-a-real-token")
    assert app_client.get(f"{V1}/swells").status_code == 401
    assert app_client.get(f"{V1}/auth/status").status_code == 200


def test_public_routes_answer_without_a_cookie(app_client: TestClient) -> None:
    assert app_client.get(f"{V1}/auth/status").status_code == 200
    r = app_client.post(f"{V1}/auth/login", json={"username": "nobody", "password": "x"})
    assert r.status_code == 401 and r.json()["code"] == "bad_credentials"  # not "unauthenticated"


def test_a_member_may_use_member_routes_and_not_admin_ones(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as admin:
        member = make_user(admin, "jo")
        for method, path in sorted(ADMIN):
            r = call(member, method, path)
            assert r.status_code == 403 and r.json()["code"] == "forbidden", (method, path)
        for method, path in sorted(MEMBER - {("POST", "/auth/logout")}):
            assert call(member, method, path).status_code not in (401, 403), (method, path)


def test_an_admin_may_use_every_route(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as admin:
        for method, path in sorted(MEMBER | ADMIN):
            if (method, path) == ("POST", "/auth/logout"):
                continue
            r = call(admin, method, path)
            assert r.status_code not in (401, 403), (method, path, r.status_code)


def test_a_disabled_account_is_locked_out_at_once(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as admin:
        member = make_user(admin, "jo")
        assert member.get(f"{V1}/swells").status_code == 200
        jo = next(u for u in admin.get(f"{V1}/users").json() if u["username"] == "jo")
        admin.patch(f"{V1}/users/{jo['id']}", json={"disabled": True})
        assert member.get(f"{V1}/swells").status_code == 401


def test_logout_ends_the_session(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as c:
        assert c.post(f"{V1}/auth/logout").json() == {"redirect": None}
        assert c.get(f"{V1}/auth/me").status_code == 401
        signed_in(c)
        assert c.get(f"{V1}/auth/me").status_code == 200


# ---- the same-origin check -------------------------------------------------------------------


def test_a_write_from_another_site_is_refused(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as c:
        for headers in (
            {"origin": "https://evil.example"},
            {"sec-fetch-site": "cross-site"},
            {"origin": "https://testserver.evil.example", "sec-fetch-site": "same-site"},
        ):
            r = c.post(f"{V1}/sessions", json={"entry": "craving"}, headers=headers)
            assert r.status_code == 403 and r.json()["code"] == "cross_site", headers
        assert c.get(f"{V1}/sessions/open").status_code == 200  # reads are not writes


def test_a_write_from_the_same_site_goes_through(settings: Settings) -> None:
    with SignedInClient(create_app(settings)) as c:
        for headers in (
            {},
            {"origin": "http://testserver"},
            {"origin": "https://testserver", "sec-fetch-site": "same-origin"},
        ):
            r = c.post(f"{V1}/sessions", json={"entry": "craving"}, headers=headers)
            assert r.status_code == 201, headers


def test_the_public_address_counts_as_the_same_site(settings: Settings) -> None:
    app = create_app(settings.model_copy(update={"public_url": "https://crest.example.org"}))
    with SignedInClient(app) as c:
        r = c.post(
            f"{V1}/sessions",
            json={"entry": "craving"},
            headers={"origin": "https://crest.example.org", "x-forwarded-host": ""},
        )
        assert r.status_code == 201


# ---- cookies and `next` ----------------------------------------------------------------------


def test_the_cookie_is_http_only_and_lax(settings: Settings) -> None:
    with TestClient(create_app(settings)) as c:
        r = c.post(f"{V1}/auth/setup", json={"username": "sam", "password": "correct horse"})
        cookie = r.headers["set-cookie"].lower()
        assert "crest_session=" in cookie and "httponly" in cookie and "samesite=lax" in cookie
        assert "path=/" in cookie and "max-age=7776000" in cookie  # 90 days
        assert "secure" not in cookie  # plain http


def test_the_cookie_is_secure_over_https_or_on_the_public_host(settings: Settings) -> None:
    with TestClient(create_app(settings), base_url="https://testserver") as c:
        r = c.post(f"{V1}/auth/setup", json={"username": "sam", "password": "correct horse"})
        assert "secure" in r.headers["set-cookie"].lower()
    public = settings.model_copy(
        update={
            "public_url": "https://testserver",
            "database_path": settings.database_path.with_name("b.db"),
        }
    )
    with TestClient(create_app(public)) as c:  # http, but this is the public host
        r = c.post(f"{V1}/auth/setup", json={"username": "sam", "password": "correct horse"})
        assert "secure" in r.headers["set-cookie"].lower()
    other = settings.model_copy(
        update={
            "public_url": "https://crest.example.org",
            "database_path": settings.database_path.with_name("c.db"),
        }
    )
    with TestClient(
        create_app(other)
    ) as c:  # http on some other host: a Secure cookie would be lost
        r = c.post(f"{V1}/auth/setup", json={"username": "sam", "password": "correct horse"})
        assert "secure" not in r.headers["set-cookie"].lower()


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, "/"),
        ("", "/"),
        ("/", "/"),
        ("/s/abc", "/s/abc"),
        ("/settings/account?connected=x", "/settings/account?connected=x"),
        ("//evil.example", "/"),
        ("/\\evil.example", "/"),
        ("/%2F%2Fevil.example", "/"),  # decodes to //evil.example
        ("/%5Cevil.example", "/"),
        ("https://evil.example", "/"),
        ("javascript:alert(1)", "/"),
        ("evil.example", "/"),
        ("/ok\n//evil.example", "/"),
        ("/ok\t", "/"),
        ("/login", "/"),
        ("/setup/", "/"),
    ],
)
def test_next_only_ever_stays_on_this_site(raw: str | None, expected: str) -> None:
    assert safe_next(raw) == expected
