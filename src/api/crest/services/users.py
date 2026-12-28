"""Accounts: who can open this crest, and what each may do.

Every write is one commit. The last active admin can never be demoted, disabled or deleted.
"""

import re
from collections.abc import Callable
from datetime import datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from crest.auth.passwords import Hasher, validate_password
from crest.models.auth_flow import AuthFlow
from crest.models.auth_session import AuthSession
from crest.models.base import utcnow
from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.next_time_note import NextTimeNote
from crest.models.profile import Profile
from crest.models.push_subscription import PushSubscription
from crest.models.report_settings import ReportSettings
from crest.models.support_settings import SupportSettings
from crest.models.trusted_contact import TrustedContact
from crest.models.urge_session import UrgeSession
from crest.models.user import User
from crest.models.user_identity import UserIdentity
from crest.models.wave_plan import WavePlan
from crest.repositories.auth_sessions import AuthSessionRepo
from crest.repositories.users import UserRepo
from crest.services.errors import (
    BadCredentials,
    Invalid,
    LastAdmin,
    NotFound,
    SetupDone,
    UsernameTaken,
)

USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{1,63}$")
# What the config's placeholder profile says when `crest.yaml` has no `profile`.
PLACEHOLDER_NAME = "friend"


def clean_username(raw: str) -> str:
    username = raw.strip().lower()
    if not USERNAME.match(username):
        raise Invalid(
            "username: use 2 to 64 lowercase letters, numbers, dots, dashes or underscores, "
            "starting with a letter or number"
        )
    return username


def clean_display_name(raw: str) -> str:
    name = raw.strip()
    if not 1 <= len(name) <= 64:
        raise Invalid("display_name: use 1 to 64 characters")
    return name


def clean_timezone(raw: str) -> str:
    try:
        ZoneInfo(raw)
    except (ZoneInfoNotFoundError, ValueError) as e:
        raise Invalid(f"timezone: unknown IANA timezone {raw!r}") from e
    return raw


def claim_orphans(db: Session, user_id: str) -> None:
    """Rows made before accounts existed (no owner) become this user's. Does not commit."""
    db.execute(update(UrgeSession).where(UrgeSession.user_id.is_(None)).values(user_id=user_id))
    db.execute(update(NextTimeNote).where(NextTimeNote.user_id.is_(None)).values(user_id=user_id))
    db.execute(
        update(Integration)
        .where(Integration.user_id.is_(None), Integration.category == "notifications")
        .values(user_id=user_id)
    )
    db.execute(
        update(PushSubscription).where(PushSubscription.user_id.is_(None)).values(user_id=user_id)
    )


class UserService:
    def __init__(
        self, db: Session, now: Callable[[], datetime] = utcnow, hasher: Hasher | None = None
    ):
        self.s, self.now = db, now
        self.hasher = hasher or Hasher()
        self.repo = UserRepo(db)
        self.sessions = AuthSessionRepo(db)

    # ---- reads -------------------------------------------------------------------------------

    def setup_required(self) -> bool:
        return self.repo.count() == 0

    def get(self, user_id: str) -> User:
        user = self.repo.get(user_id)
        if user is None:
            raise NotFound(f"user {user_id!r} not found")
        return user

    def all(self) -> list[User]:
        return self.repo.all()

    # ---- making accounts ---------------------------------------------------------------------

    def _defaults(self, username: str) -> tuple[str, str]:
        profile = self.s.get(Profile, 1)
        name = profile.name if profile and profile.name != PLACEHOLDER_NAME else username
        return name, profile.timezone if profile else "UTC"

    def create_first_admin(
        self,
        username: str,
        password: str,
        display_name: str | None = None,
        timezone: str | None = None,
    ) -> User:
        if self.repo.count() > 0:
            raise SetupDone("crest already has an account; sign in instead")
        user = self._new(username, display_name, timezone, role=UserRole.ADMIN, password=password)
        self.s.flush()
        claim_orphans(self.s, user.id)
        self.s.commit()
        return user

    def create(
        self,
        username: str,
        role: UserRole = UserRole.MEMBER,
        password: str | None = None,
        display_name: str | None = None,
        email: str | None = None,
        timezone: str | None = None,
        commit: bool = True,
    ) -> User:
        """An account made by an admin. No password means it signs in through a provider.
        `commit=False` leaves the unit of work to the caller (a sign-in makes the account and
        its connection to the provider together)."""
        user = self._new(username, display_name, timezone, role=role, password=password)
        user.email = (email or "").strip() or None
        if commit:
            self.s.commit()
        else:
            self.s.flush()
        return user

    def _new(
        self,
        username: str,
        display_name: str | None,
        timezone: str | None,
        *,
        role: UserRole,
        password: str | None,
    ) -> User:
        username = clean_username(username)
        if self.repo.by_username(username) is not None:
            raise UsernameTaken(f"username {username!r} is taken")
        default_name, default_tz = self._defaults(username)
        if password is not None:
            validate_password(password)
        user = User(
            username=username,
            display_name=clean_display_name(display_name or default_name),
            role=role,
            password_hash=self.hasher.hash(password) if password is not None else None,
            timezone=clean_timezone(timezone or default_tz),
            disabled=False,
        )
        self.s.add(user)
        return user

    # ---- changing them -----------------------------------------------------------------------

    def _guard_last_admin(self, user: User) -> None:
        if (
            user.role is UserRole.ADMIN
            and not user.disabled
            and (self.repo.count_active_admins() <= 1)
        ):
            raise LastAdmin("this is the last admin; make someone else an admin first")

    def update(
        self,
        user_id: str,
        *,
        display_name: str | None = None,
        email: str | None = None,
        role: UserRole | None = None,
        disabled: bool | None = None,
        timezone: str | None = None,
    ) -> User:
        user = self.get(user_id)
        losing_admin = (role is not None and role is not UserRole.ADMIN) or disabled is True
        if losing_admin:
            self._guard_last_admin(user)
        if display_name is not None:
            user.display_name = clean_display_name(display_name)
        if email is not None:
            user.email = email.strip() or None
        if timezone is not None:
            user.timezone = clean_timezone(timezone)
        if role is not None:
            user.role = role
        if disabled is not None:
            user.disabled = disabled
            if disabled:
                self.sessions.delete_for_user(user.id)
        self.s.commit()
        return user

    def update_me(
        self, user_id: str, *, display_name: str | None = None, timezone: str | None = None
    ) -> User:
        user = self.get(user_id)
        if display_name is not None:
            user.display_name = clean_display_name(display_name)
        if timezone is not None:
            user.timezone = clean_timezone(timezone)
        self.s.commit()
        return user

    def set_password(self, user_id: str, new: str) -> None:
        """An admin's reset. Signs the person out everywhere."""
        user = self.get(user_id)
        validate_password(new)
        user.password_hash = self.hasher.hash(new)
        self.sessions.delete_for_user(user.id)
        self.s.commit()

    def change_password(
        self, user_id: str, current: str | None, new: str, keep_session_id: str | None = None
    ) -> None:
        user = self.get(user_id)
        if user.password_hash is not None and not (
            current is not None and self.hasher.verify(user.password_hash, current)
        ):
            raise BadCredentials("that is not your current password")
        validate_password(new)
        user.password_hash = self.hasher.hash(new)
        self.sessions.delete_for_user(user.id, except_id=keep_session_id)
        self.s.commit()

    def delete(self, user_id: str, actor_id: str) -> None:
        user = self.get(user_id)
        if user.id == actor_id:
            raise Invalid("you can't delete the account you are signed in with")
        self._guard_last_admin(user)
        # Explicit, so a missing ON DELETE CASCADE can never leave someone's journal behind.
        # Events, break runs, check-backs and slips go with their wave through the database.
        for model in (
            NextTimeNote,
            UrgeSession,
            PushSubscription,
            AuthSession,
            UserIdentity,
            TrustedContact,
            SupportSettings,
            ReportSettings,
            WavePlan,
        ):
            self.s.execute(delete(model).where(model.user_id == user.id))
        self.s.execute(delete(AuthFlow).where(AuthFlow.link_user_id == user.id))
        self.s.execute(delete(Integration).where(Integration.user_id == user.id))
        self.s.delete(user)
        self.s.commit()

    def unlink_identity(self, user_id: str, identity_id: str) -> None:
        user = self.get(user_id)
        identity = self.repo.identity_by_id(user_id, identity_id)
        if identity is None:
            raise NotFound("that sign-in is not connected")
        others = [i for i in self.repo.identities_for(user_id) if i.id != identity.id]
        if user.password_hash is None and not others:
            raise Invalid("this is your only way to sign in; set a password first")
        self.s.delete(identity)
        self.s.commit()
