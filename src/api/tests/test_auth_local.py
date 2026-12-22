"""Password sign-in, browser sessions, the throttle and the local-login switch."""

from datetime import timedelta

import pytest
from argon2 import PasswordHasher
from sqlalchemy.orm import Session

from crest.auth.devices import device_label
from crest.auth.passwords import Hasher
from crest.auth.throttle import LIMIT, Throttle
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.user_identity import UserIdentity
from crest.services.auth import SLIDE_EVERY, AuthService, hash_token
from crest.services.errors import (
    AccountDisabled,
    BadCredentials,
    Invalid,
    LocalLoginOff,
    NotFound,
    TooManyAttempts,
)
from crest.services.users import UserService
from tests.conftest import FakeClock

HASHER = Hasher(fast=True)
UA = "Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0"


@pytest.fixture
def auth(db: Session, clock: FakeClock) -> AuthService:
    return AuthService(db, clock, HASHER, session_days=90)


@pytest.fixture
def users(db: Session, clock: FakeClock) -> UserService:
    return UserService(db, clock, HASHER)


@pytest.fixture
def sam(users: UserService):
    return users.create_first_admin("sam", "correct horse", "Sam", "UTC")


def test_login_returns_a_session_that_resolves(auth: AuthService, sam) -> None:
    user, token = auth.login("SAM", "correct horse", "1.2.3.4", UA)
    assert user.id == sam.id and user.last_login_at is not None
    found = auth.resolve(token)
    assert found is not None and found[0].id == sam.id
    assert found[1].label == "Firefox on Android"


def test_only_the_hash_of_the_token_is_stored(auth: AuthService, sam, db: Session) -> None:
    _, token = auth.login("sam", "correct horse", None, UA)
    stored = [s.token_hash for s in auth.list_sessions(sam.id)]
    assert stored == [hash_token(token)] and token not in stored


def test_every_login_gets_a_new_token(auth: AuthService, sam) -> None:
    _, a = auth.login("sam", "correct horse", None, UA)
    _, b = auth.login("sam", "correct horse", None, UA)
    assert a != b


def test_wrong_password_and_unknown_user_look_the_same(auth: AuthService, sam) -> None:
    with pytest.raises(BadCredentials) as wrong:
        auth.login("sam", "nope nope", None, UA)
    with pytest.raises(BadCredentials) as unknown:
        auth.login("ghost", "nope nope", None, UA)
    assert str(wrong.value) == str(unknown.value)


def test_an_unknown_user_still_costs_one_verify(auth: AuthService, monkeypatch) -> None:
    calls: list[str] = []
    real = auth.hasher.verify
    monkeypatch.setattr(
        auth.hasher, "verify", lambda stored, pw: calls.append(stored) or real(stored, pw)
    )
    with pytest.raises(BadCredentials):
        auth.login("ghost", "nope nope", None, UA)
    assert calls == [auth.hasher.dummy]


def test_a_disabled_account_is_told_only_after_the_right_password(
    auth: AuthService, users: UserService, sam
) -> None:
    jo = users.create("jo", password="correct horse")
    users.update(jo.id, disabled=True)
    with pytest.raises(BadCredentials):
        auth.login("jo", "wrong wrong", None, UA)
    with pytest.raises(AccountDisabled):
        auth.login("jo", "correct horse", None, UA)


def test_an_account_without_a_password_cannot_use_one(auth: AuthService, users, sam) -> None:
    users.create("jo", password=None)
    with pytest.raises(BadCredentials):
        auth.login("jo", "", None, UA)


def test_an_old_hash_is_upgraded_on_login(auth: AuthService, users: UserService, sam) -> None:
    sam.password_hash = PasswordHasher(time_cost=1, memory_cost=16, parallelism=1).hash(
        "correct horse"
    )
    auth.s.commit()
    assert HASHER.needs_rehash(sam.password_hash)
    auth.login("sam", "correct horse", None, UA)
    assert not HASHER.needs_rehash(sam.password_hash or "")


def test_a_session_slides_but_not_on_every_read(auth: AuthService, clock: FakeClock, sam) -> None:
    _, token = auth.login("sam", "correct horse", None, UA)
    first = auth.resolve(token)
    assert first is not None
    expires = first[1].expires_at
    clock.advance(minutes=1)
    again = auth.resolve(token)
    assert again is not None and again[1].expires_at == expires  # too soon to write
    clock.advance(seconds=SLIDE_EVERY.total_seconds())
    later = auth.resolve(token)
    assert later is not None and later[1].expires_at > expires


def test_a_session_ends_after_the_idle_period(auth: AuthService, clock: FakeClock, sam) -> None:
    _, token = auth.login("sam", "correct horse", None, UA)
    clock.advance(days=89)
    assert auth.resolve(token) is not None  # and that visit slides it
    clock.advance(days=89)
    assert auth.resolve(token) is not None
    clock.advance(days=91)
    assert auth.resolve(token) is None
    assert auth.list_sessions(sam.id) == []


def test_logout_ends_only_that_session(auth: AuthService, sam) -> None:
    _, a = auth.login("sam", "correct horse", None, UA)
    _, b = auth.login("sam", "correct horse", None, UA)
    ended = auth.logout(a)
    assert ended is not None and ended.user_id == sam.id
    assert auth.resolve(a) is None and auth.resolve(b) is not None
    assert auth.logout("not a token") is None


def test_revoke_and_sign_out_others(auth: AuthService, sam) -> None:
    for _ in range(3):
        auth.login("sam", "correct horse", None, UA)
    mine = auth.list_sessions(sam.id)
    auth.revoke(sam.id, mine[0].id)
    assert len(auth.list_sessions(sam.id)) == 2
    auth.revoke_others(sam.id, mine[1].id)
    assert [s.id for s in auth.list_sessions(sam.id)] == [mine[1].id]
    with pytest.raises(NotFound):
        auth.revoke(sam.id, "missing")


def test_changing_a_password_keeps_only_the_current_device(
    auth: AuthService, users: UserService, sam
) -> None:
    _, here = auth.login("sam", "correct horse", None, UA)
    _, there = auth.login("sam", "correct horse", None, UA)
    current = auth.resolve(here)
    assert current is not None
    users.change_password(sam.id, "correct horse", "another good one", current[1].id)
    assert auth.resolve(here) is not None and auth.resolve(there) is None


def test_an_admin_reset_signs_everyone_out(auth: AuthService, users: UserService, sam) -> None:
    _, token = auth.login("sam", "correct horse", None, UA)
    users.set_password(sam.id, "another good one")
    assert auth.resolve(token) is None
    auth.login("sam", "another good one", None, UA)


# ---- throttle --------------------------------------------------------------------------------


def test_too_many_failures_lock_a_username_for_a_while(
    auth: AuthService, clock: FakeClock, sam
) -> None:
    for i in range(LIMIT):
        with pytest.raises(BadCredentials):
            auth.login("sam", "nope nope", f"10.0.0.{i}", UA)
    with pytest.raises(TooManyAttempts) as locked:
        auth.login("sam", "correct horse", "10.9.9.9", UA)  # even the right password
    assert locked.value.extra and int(str(locked.value.extra["retry_after"])) > 0
    clock.advance(minutes=16)
    auth.login("sam", "correct horse", "10.9.9.9", UA)


def test_failures_from_one_address_lock_that_address(auth: AuthService, clock, sam) -> None:
    for i in range(LIMIT):
        with pytest.raises(BadCredentials):
            auth.login(f"ghost{i}", "nope nope", "5.5.5.5", UA)
    with pytest.raises(TooManyAttempts):
        auth.login("sam", "correct horse", "5.5.5.5", UA)


def test_a_success_clears_the_username_counter(auth: AuthService, sam) -> None:
    for _ in range(LIMIT - 1):
        with pytest.raises(BadCredentials):
            auth.login("sam", "nope nope", "1.1.1.1", UA)
    auth.login("sam", "correct horse", "2.2.2.2", UA)
    with pytest.raises(BadCredentials):  # counted from zero again, not locked
        auth.login("sam", "nope nope", "3.3.3.3", UA)


def test_the_throttle_forgets_old_failures(clock: FakeClock) -> None:
    t = Throttle(clock)
    for _ in range(LIMIT):
        t.fail("k")
    with pytest.raises(TooManyAttempts):
        t.check("k")
    clock.advance(minutes=15, seconds=1)
    t.check("k")


# ---- the local-login switch ------------------------------------------------------------------


def _provider(db: Session, enabled: bool = True) -> Integration:
    p = Integration(category="auth", kind="oidc", name="p", config={}, enabled=enabled)
    db.add(p)
    db.commit()
    return p


def test_password_sign_in_cannot_be_turned_off_without_a_provider(auth: AuthService, sam) -> None:
    with pytest.raises(Invalid):
        auth.update_settings(sam, local_login=False)


def test_nor_before_the_admin_has_connected_their_own_account(
    auth: AuthService, db: Session, sam
) -> None:
    _provider(db)
    with pytest.raises(Invalid, match="lock yourself out"):
        auth.update_settings(sam, local_login=False)


def test_turning_it_off_blocks_passwords_for_members_but_not_a_stranded_admin(
    auth: AuthService, users: UserService, db: Session, sam
) -> None:
    provider = _provider(db)
    db.add(UserIdentity(user_id=sam.id, provider_id=provider.id, subject="s", issuer="https://i"))
    db.commit()
    jo = users.create("jo", password="correct horse")
    auth.update_settings(sam, local_login=False)
    with pytest.raises(LocalLoginOff):
        auth.login("jo", "correct horse", None, UA)
    with pytest.raises(LocalLoginOff):  # sam is an admin, but a provider is enabled
        auth.login("sam", "correct horse", None, UA)
    provider.enabled = False  # the provider broke: an admin may still get in to fix it
    db.commit()
    auth.login("sam", "correct horse", None, UA)
    with pytest.raises(LocalLoginOff):
        auth.login("jo", "correct horse", None, UA)
    assert jo.role is UserRole.MEMBER


def test_device_labels() -> None:
    assert device_label(UA) == "Firefox on Android"
    mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605 Version/17 Safari/605"
    assert device_label(mac) == "Safari on Mac"
    assert device_label("curl/8.0") == "A browser"
    assert device_label(None) == "A browser"


def test_expired_sessions_are_swept_on_the_next_sign_in(
    auth: AuthService, clock: FakeClock, sam
) -> None:
    auth.start_session(sam, AuthMethod.PASSWORD)
    clock.advance(days=100)
    auth.start_session(sam, AuthMethod.PASSWORD)
    assert len(auth.list_sessions(sam.id)) == 1
    assert timedelta(0) < auth.list_sessions(sam.id)[0].expires_at - clock()


# ---- over HTTP, and the environment bootstrap ------------------------------------------------


def test_the_login_route_says_how_long_to_wait(settings, clock) -> None:
    from fastapi.testclient import TestClient

    from crest.main import create_app

    app = create_app(settings)
    app.state.clock = clock
    with TestClient(app) as c:
        c.post("/api/v1/auth/setup", json={"username": "sam", "password": "correct horse"})
        for _ in range(LIMIT):
            c.post("/api/v1/auth/login", json={"username": "sam", "password": "wrong wrong"})
        r = c.post("/api/v1/auth/login", json={"username": "sam", "password": "correct horse"})
        assert r.status_code == 429 and r.json()["code"] == "too_many_attempts"
        assert int(r.headers["retry-after"]) == r.json()["retry_after"] > 0


def test_the_first_admin_can_come_from_the_environment(settings) -> None:
    from fastapi.testclient import TestClient

    from crest.main import create_app

    env = settings.model_copy(update={"admin_username": "Root", "admin_password": "correct horse"})
    with TestClient(create_app(env)) as c:
        assert c.get("/api/v1/auth/status").json()["setup_required"] is False
        r = c.post("/api/v1/auth/login", json={"username": "root", "password": "correct horse"})
        assert r.status_code == 200 and r.json()["role"] == "admin"
    with TestClient(create_app(env)) as c:  # a second start changes nothing
        assert (
            len(
                c.post(
                    "/api/v1/auth/login", json={"username": "root", "password": "correct horse"}
                ).json()["username"]
            )
            > 0
        )


def test_a_bad_environment_admin_stops_the_start(settings) -> None:
    from fastapi.testclient import TestClient

    from crest.main import create_app

    env = settings.model_copy(update={"admin_username": "Root", "admin_password": "short"})
    with pytest.raises(Invalid), TestClient(create_app(env)):
        pass
