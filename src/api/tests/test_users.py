"""Accounts: creating, changing and deleting them, and the last-admin rule."""

import pytest
from sqlalchemy.orm import Session

from crest.auth.passwords import Hasher
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.urge_session import UrgeSession
from crest.models.user_identity import UserIdentity
from crest.services.auth import AuthService
from crest.services.errors import (
    BadCredentials,
    Invalid,
    LastAdmin,
    NotFound,
    SetupDone,
    UsernameTaken,
)
from crest.services.users import UserService
from tests.conftest import FakeClock

HASHER = Hasher(fast=True)


@pytest.fixture
def users(db: Session, clock: FakeClock) -> UserService:
    return UserService(db, clock, HASHER)


@pytest.fixture
def admin(users: UserService):
    return users.create_first_admin("sam", "correct horse", "Sam", "UTC")


def test_setup_is_needed_until_the_first_account(users: UserService) -> None:
    assert users.setup_required() is True
    users.create_first_admin("sam", "correct horse")
    assert users.setup_required() is False
    with pytest.raises(SetupDone):
        users.create_first_admin("jo", "correct horse")


def test_first_admin_claims_rows_made_before_accounts(db: Session, users: UserService) -> None:
    from crest.models.base import utcnow
    from crest.models.enums.session_entry import SessionEntry
    from crest.repositories.config import ConfigRepo

    version = ConfigRepo(db).current_version_id()
    assert version is not None
    db.add(UrgeSession(entry=SessionEntry.CRAVING, config_version_id=version, started_at=utcnow()))
    db.add(Integration(category="notifications", kind="apprise", name="n", config={}))
    db.add(Integration(category="auth", kind="oidc", name="p", config={}))
    db.commit()
    admin = users.create_first_admin("sam", "correct horse")
    assert [s.user_id for s in db.query(UrgeSession)] == [admin.id]
    owners = {i.category: i.user_id for i in db.query(Integration)}
    assert owners == {"notifications": admin.id, "auth": None}  # providers stay instance-wide


def test_first_admin_takes_name_and_zone_from_the_profile_default(users: UserService) -> None:
    admin = users.create_first_admin("sam", "correct horse")
    assert admin.role is UserRole.ADMIN
    assert admin.timezone  # from the config's profile row
    assert admin.display_name  # the profile name, else the username


@pytest.mark.parametrize("bad", ["a", "Has Space", "-lead", "x" * 65, "ü", ""])
def test_usernames_are_checked(users: UserService, bad: str) -> None:
    with pytest.raises(Invalid):
        users.create(bad, password="correct horse")


def test_usernames_are_lowercased_and_unique(users: UserService, admin) -> None:
    with pytest.raises(UsernameTaken):
        users.create("SAM", password="correct horse")
    assert users.create("Jo.Park", password="correct horse").username == "jo.park"


@pytest.mark.parametrize("bad", ["short", "x" * 257, "         "])
def test_passwords_are_checked(users: UserService, bad: str) -> None:
    with pytest.raises(Invalid):
        users.create("jo", password=bad)


def test_a_bad_timezone_is_refused(users: UserService, admin) -> None:
    with pytest.raises(Invalid):
        users.update_me(admin.id, timezone="Mars/Olympus")


def test_an_account_can_be_made_without_a_password(users: UserService) -> None:
    jo = users.create("jo", password=None)
    assert jo.password_hash is None


def test_the_last_admin_is_protected(users: UserService, admin) -> None:
    with pytest.raises(LastAdmin):
        users.update(admin.id, role=UserRole.MEMBER)
    with pytest.raises(LastAdmin):
        users.update(admin.id, disabled=True)
    other = users.create("jo", role=UserRole.ADMIN, password="correct horse")
    users.update(admin.id, role=UserRole.MEMBER)  # fine now: jo is an admin too
    with pytest.raises(LastAdmin):
        users.update(other.id, disabled=True)


def test_a_disabled_admin_does_not_count(users: UserService, admin) -> None:
    jo = users.create("jo", role=UserRole.ADMIN, password="correct horse")
    users.update(jo.id, disabled=True)
    with pytest.raises(LastAdmin):
        users.update(admin.id, role=UserRole.MEMBER)


def test_you_cannot_delete_yourself(users: UserService, admin) -> None:
    users.create("jo", role=UserRole.ADMIN, password="correct horse")
    with pytest.raises(Invalid):
        users.delete(admin.id, admin.id)


def test_deleting_the_last_admin_is_refused(users: UserService, admin) -> None:
    jo = users.create("jo", password="correct horse")
    with pytest.raises(LastAdmin):
        users.delete(admin.id, jo.id)


def test_delete_removes_the_account(users: UserService, admin) -> None:
    jo = users.create("jo", password="correct horse")
    users.delete(jo.id, admin.id)
    with pytest.raises(NotFound):
        users.get(jo.id)


def test_disabling_signs_the_person_out(db: Session, clock: FakeClock, users: UserService, admin):
    auth = AuthService(db, clock, HASHER)
    jo = users.create("jo", password="correct horse")
    token = auth.start_session(jo, AuthMethod.PASSWORD)
    assert auth.resolve(token) is not None
    users.update(jo.id, disabled=True)
    assert auth.resolve(token) is None


def test_change_password_needs_the_current_one(users: UserService, admin) -> None:
    with pytest.raises(BadCredentials):
        users.change_password(admin.id, "wrong wrong", "another good one")
    users.change_password(admin.id, "correct horse", "another good one")
    assert HASHER.verify(users.get(admin.id).password_hash or "", "another good one")


def test_a_provider_only_account_can_set_a_first_password(users: UserService) -> None:
    jo = users.create("jo", password=None)
    users.change_password(jo.id, None, "a fine password")
    assert users.get(jo.id).password_hash is not None


def test_unlinking_the_only_way_in_is_refused(db: Session, users: UserService, admin) -> None:
    provider = Integration(category="auth", kind="oidc", name="p", config={})
    db.add(provider)
    db.flush()
    jo = users.create("jo", password=None)
    ident = UserIdentity(user_id=jo.id, provider_id=provider.id, subject="s", issuer="https://i")
    db.add(ident)
    db.commit()
    with pytest.raises(Invalid):
        users.unlink_identity(jo.id, ident.id)
    users.change_password(jo.id, None, "a fine password")
    users.unlink_identity(jo.id, ident.id)
    with pytest.raises(NotFound):
        users.unlink_identity(jo.id, ident.id)
