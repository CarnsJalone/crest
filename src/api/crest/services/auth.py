"""Signing in and out: password logins, browser sessions, and the sign-in settings."""

import hashlib
import secrets
from collections.abc import Callable
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from crest.auth.devices import device_label
from crest.auth.passwords import Hasher
from crest.auth.throttle import Throttle
from crest.models.auth_session import AuthSession
from crest.models.auth_settings import AuthSettings
from crest.models.base import utcnow
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole
from crest.models.user import User
from crest.repositories.auth_sessions import AuthSessionRepo
from crest.repositories.users import UserRepo
from crest.services.errors import (
    AccountDisabled,
    BadCredentials,
    Invalid,
    LocalLoginOff,
    NotFound,
)

# A session's expiry slides forward at most this often, which keeps reads from writing every time.
SLIDE_EVERY = timedelta(minutes=10)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class AuthService:
    def __init__(
        self,
        db: Session,
        now: Callable[[], datetime] = utcnow,
        hasher: Hasher | None = None,
        *,
        session_days: int = 90,
        throttle: Throttle | None = None,
    ):
        self.s, self.now = db, now
        self.hasher = hasher or Hasher()
        self.session_days = session_days
        self.throttle = throttle or Throttle(now)
        self.users = UserRepo(db)
        self.sessions = AuthSessionRepo(db)

    # ---- sign-in settings --------------------------------------------------------------------

    def _settings(self) -> AuthSettings:
        row = self.s.get(AuthSettings, 1)
        if row is None:
            row = AuthSettings(id=1, local_login=True)
            self.s.add(row)
            self.s.flush()
        return row

    def local_login(self) -> bool:
        return self._settings().local_login

    def update_settings(self, actor: User, local_login: bool) -> AuthSettings:
        """Turning passwords off needs a provider and a way for you to use it."""
        if not local_login:
            if not self.users.enabled_providers():
                raise Invalid("turn on a sign-in provider first, or you could not sign in")
            if not self.users.identities_for(actor.id):
                raise Invalid(
                    "connect your own account to a provider first, or you would lock yourself out"
                )
        row = self._settings()
        row.local_login = local_login
        self.s.commit()
        return row

    # ---- password sign-in --------------------------------------------------------------------

    def login(
        self, username: str, password: str, ip: str | None, user_agent: str | None
    ) -> tuple[User, str]:
        name = username.strip().lower()
        keys = (f"user:{name}", f"ip:{ip or '?'}")
        self.throttle.check(*keys)
        user = self.users.by_username(name)
        if user is None or user.password_hash is None:
            self.hasher.verify(self.hasher.dummy, password)  # same cost as a real check
            self.throttle.fail(*keys)
            raise BadCredentials("that username and password don't match")
        if not self.hasher.verify(user.password_hash, password):
            self.throttle.fail(*keys)
            raise BadCredentials("that username and password don't match")
        if user.disabled:
            raise AccountDisabled("this account is turned off")
        if not self.local_login() and not (
            user.role is UserRole.ADMIN and not self.users.enabled_providers()
        ):
            raise LocalLoginOff("password sign-in is turned off; use a sign-in provider")
        if self.hasher.needs_rehash(user.password_hash):
            user.password_hash = self.hasher.hash(password)
        self.throttle.clear(keys[0])
        user.last_login_at = self.now()
        token = self.start_session(user, AuthMethod.PASSWORD, user_agent=user_agent)
        return user, token

    # ---- browser sessions --------------------------------------------------------------------

    def start_session(
        self,
        user: User,
        method: AuthMethod,
        *,
        provider_id: str | None = None,
        id_token: str | None = None,
        user_agent: str | None = None,
    ) -> str:
        """Always a fresh token (never reuse one across sign-ins). Commits."""
        now = self.now()
        token = secrets.token_urlsafe(32)
        self.s.add(
            AuthSession(
                token_hash=hash_token(token),
                user_id=user.id,
                method=method,
                provider_id=provider_id,
                id_token=id_token,
                label=device_label(user_agent),
                created_at=now,
                last_seen_at=now,
                expires_at=now + timedelta(days=self.session_days),
            )
        )
        self.sessions.delete_expired(now)
        self.s.commit()
        return token

    def resolve(self, token: str | None) -> tuple[User, AuthSession] | None:
        if not token:
            return None
        row = self.sessions.by_token_hash(hash_token(token))
        if row is None:
            return None
        now = self.now()
        user = self.users.get(row.user_id)
        if row.expires_at <= now or user is None or user.disabled:
            self.s.delete(row)
            self.s.commit()
            return None
        if now - row.last_seen_at >= SLIDE_EVERY:
            row.last_seen_at = now
            row.expires_at = now + timedelta(days=self.session_days)
            self.s.commit()
        return user, row

    def logout(self, token: str | None) -> AuthSession | None:
        """Ends the session and returns it (the caller may need its provider and id token)."""
        row = self.sessions.by_token_hash(hash_token(token)) if token else None
        if row is None:
            return None
        snapshot = AuthSession(
            id=row.id,
            user_id=row.user_id,
            method=row.method,
            provider_id=row.provider_id,
            id_token=row.id_token,
            label=row.label,
        )
        self.s.delete(row)
        self.s.commit()
        return snapshot

    def list_sessions(self, user_id: str) -> list[AuthSession]:
        return self.sessions.for_user(user_id)

    def revoke(self, user_id: str, session_id: str) -> None:
        row = self.sessions.get(user_id, session_id)
        if row is None:
            raise NotFound("that device is not signed in")
        self.s.delete(row)
        self.s.commit()

    def revoke_others(self, user_id: str, current_id: str) -> None:
        self.sessions.delete_for_user(user_id, except_id=current_id)
        self.s.commit()

    def sign_out_everywhere(self, user_id: str) -> None:
        self.sessions.delete_for_user(user_id)
        self.s.commit()
