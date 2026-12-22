"""Signing in (or connecting an account) through an OIDC provider.

The callback is the delicate part, so its steps are in order and each one can only refuse:
state -> code exchange -> ID token -> claims -> groups -> which account -> role -> session.
"""

import logging
import re
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy import delete
from sqlalchemy.orm import Session

from crest.auth.oidc.client import OidcClient, as_list, get_path, new_pkce
from crest.auth.oidc.config import OidcConfig
from crest.auth.oidc.errors import OidcError
from crest.models.auth_flow import AuthFlow
from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole
from crest.models.integration import Integration
from crest.models.user import User
from crest.models.user_identity import UserIdentity
from crest.repositories.users import UserRepo
from crest.services.auth import AuthService
from crest.services.auth_providers import AuthProviderService
from crest.services.errors import AccountDisabled, Invalid, NotFound, SignInRefused
from crest.services.users import USERNAME, UserService

log = logging.getLogger("crest.auth")

FLOW_LIFETIME = timedelta(minutes=10)


@dataclass(frozen=True)
class SignedIn:
    user: User
    token: str | None  # None when an account was only connected (it was already signed in)
    next_path: str
    linked: bool


def _username_from(claims: dict[str, Any], cfg: OidcConfig) -> str | None:
    """A username the person's claims suggest, cleaned to what crest allows."""
    raw = claims.get(cfg.username_claim)
    if not isinstance(raw, str) or not raw.strip():
        email = claims.get(cfg.email_claim)
        raw = email.split("@")[0] if isinstance(email, str) and "@" in email else None
    if not raw:
        return None
    name = re.sub(r"[^a-z0-9._-]+", "-", raw.strip().lower()).strip("-._")[:64]
    return name if USERNAME.match(name) else None


class OidcLoginService:
    def __init__(
        self,
        db: Session,
        now: Callable[[], datetime],
        client: OidcClient,
        auth: AuthService,
        users: UserService,
    ):
        self.s, self.now, self.client = db, now, client
        self.auth, self.users = auth, users
        self.providers = AuthProviderService(db, now, client)
        self.repo = UserRepo(db)

    # ---- step one: send the browser to the provider ------------------------------------------

    def start(
        self,
        provider_id: str,
        *,
        next_path: str,
        redirect_uri: str,
        link_user_id: str | None = None,
    ) -> tuple[str, str]:
        """Returns (the provider's sign-in address, the state to keep in a cookie)."""
        row = self.providers.enabled_row(provider_id)
        cfg = self.providers.config_of(row)
        try:
            disc = self.client.discover(cfg.issuer)
        except OidcError as e:
            raise SignInRefused(str(e), reason="provider") from e
        now = self.now()
        self.s.execute(delete(AuthFlow).where(AuthFlow.expires_at <= now))
        state, nonce = secrets.token_urlsafe(32), secrets.token_urlsafe(32)
        verifier, challenge = new_pkce()
        self.s.add(
            AuthFlow(
                state=state,
                provider_id=row.id,
                nonce=nonce,
                code_verifier=verifier,
                next_path=next_path,
                link_user_id=link_user_id,
                created_at=now,
                expires_at=now + FLOW_LIFETIME,
            )
        )
        self.s.commit()
        url = self.client.authorization_url(
            disc, cfg, redirect_uri=redirect_uri, state=state, nonce=nonce, challenge=challenge
        )
        return url, state

    # ---- step two: the provider sends the person back ----------------------------------------

    def _take_flow(self, provider_id: str, state: str | None, cookie_state: str | None) -> AuthFlow:
        """The pending sign-in for this state, used up whatever happens next."""
        if not state or not cookie_state or not secrets.compare_digest(state, cookie_state):
            if state:  # a flow nobody can finish; do not leave it lying around
                self.s.execute(delete(AuthFlow).where(AuthFlow.state == state))
                self.s.commit()
            raise SignInRefused("this sign-in did not start here", reason="invalid")
        flow = self.s.get(AuthFlow, state)
        if flow is None:
            raise SignInRefused("this sign-in was already used or has expired", reason="invalid")
        copy = AuthFlow(
            state=flow.state,
            provider_id=flow.provider_id,
            nonce=flow.nonce,
            code_verifier=flow.code_verifier,
            next_path=flow.next_path,
            link_user_id=flow.link_user_id,
            expires_at=flow.expires_at,
        )
        self.s.delete(flow)
        self.s.commit()
        if copy.provider_id != provider_id or copy.expires_at <= self.now():
            raise SignInRefused("this sign-in was already used or has expired", reason="invalid")
        return copy

    def callback(
        self,
        provider_id: str,
        *,
        code: str | None,
        state: str | None,
        cookie_state: str | None,
        provider_error: str | None,
        redirect_uri: str,
        user_agent: str | None,
    ) -> SignedIn:
        flow = self._take_flow(provider_id, state, cookie_state)
        if provider_error or not code:
            raise SignInRefused("the provider did not finish signing you in", reason="provider")
        row = self.providers.enabled_row(provider_id)
        cfg = self.providers.config_of(row)
        try:
            disc = self.client.discover(cfg.issuer)
            tokens = self.client.exchange(
                disc, cfg, code=code, verifier=flow.code_verifier, redirect_uri=redirect_uri
            )
        except OidcError as e:
            log.warning("sign-in via %s failed: %s", provider_id, e)
            raise SignInRefused(str(e), reason="provider") from e
        try:
            claims = self.client.verify_id_token(disc, cfg, tokens.id_token, nonce=flow.nonce)
            info = self.client.userinfo(disc, tokens.access_token)
        except OidcError as e:
            log.warning("sign-in via %s failed: %s", provider_id, e)
            raise SignInRefused(str(e), reason="invalid") from e
        if info:
            if info.get("sub") != claims["sub"]:
                raise SignInRefused(
                    "the provider's user info is for someone else", reason="invalid"
                )
            claims = {**claims, **info}

        groups = as_list(get_path(claims, cfg.groups_claim)) if cfg.groups_claim else []
        if cfg.allowed_groups and not set(groups) & set(cfg.allowed_groups):
            raise SignInRefused(
                "this account is not in a group that may sign in", reason="not_allowed"
            )

        user = self._account(row, cfg, claims, groups, flow.link_user_id)
        if user.disabled:
            raise AccountDisabled("this account is turned off")
        self._sync_role(user, cfg, groups)
        now = self.now()
        user.last_login_at = now
        self.s.commit()
        if flow.link_user_id is not None:
            return SignedIn(user, None, flow.next_path, linked=True)
        token = self.auth.start_session(
            user,
            AuthMethod.OIDC,
            provider_id=row.id,
            id_token=tokens.id_token if cfg.end_provider_session else None,
            user_agent=user_agent,
        )
        return SignedIn(user, token, flow.next_path, linked=False)

    # ---- which account is this? --------------------------------------------------------------

    def _identity_email(self, claims: dict[str, Any], cfg: OidcConfig) -> str | None:
        email = claims.get(cfg.email_claim)
        return email.strip() if isinstance(email, str) and email.strip() else None

    def _account(
        self,
        row: Integration,
        cfg: OidcConfig,
        claims: dict[str, Any],
        groups: list[str],
        link_user_id: str | None,
    ) -> User:
        subject: str = claims["sub"]
        email = self._identity_email(claims, cfg)
        known = self.repo.identity(row.id, subject)

        if link_user_id is not None:  # a signed-in person is connecting this provider
            user = self.repo.get(link_user_id)
            if user is None:
                raise NotFound("that account is gone")
            if known is not None and known.user_id != user.id:
                raise Invalid("that account at the provider is already connected to someone else")
            if known is None:
                self._attach(user, row, cfg, subject, email)
            else:
                known.email, known.last_login_at = email, self.now()
            return user

        if known is not None:
            known.email, known.last_login_at = email, self.now()
            user = self.repo.get(known.user_id)
            assert user is not None  # the identity cascades with its user
            return user

        if cfg.link_by_email and email and claims.get("email_verified") is True:
            matches = self.repo.by_email(email)
            if len(matches) == 1:
                self._attach(matches[0], row, cfg, subject, email)
                return matches[0]

        username = _username_from(claims, cfg)
        if username is not None:
            invited = self.repo.by_username(username)
            # An account an admin made for them: no password, and never signed in anywhere yet.
            if (
                invited is not None
                and invited.password_hash is None
                and not self.repo.identities_for(invited.id)
            ):
                self._attach(invited, row, cfg, subject, email)
                return invited

        if not cfg.auto_register:
            raise SignInRefused("there is no account for you yet", reason="no_account")
        if username is None:
            raise SignInRefused("your provider gave no usable username", reason="no_account")
        if self.repo.by_username(username) is not None:
            raise SignInRefused("that username is already used here", reason="username_taken")
        name = claims.get(cfg.display_name_claim)
        role = UserRole.ADMIN if set(groups) & set(cfg.admin_groups) else UserRole.MEMBER
        user = self.users.create(
            username,
            role=role,
            password=None,
            display_name=name.strip()[:64] if isinstance(name, str) and name.strip() else None,
            email=email,
            commit=False,
        )
        self._attach(user, row, cfg, subject, email)
        return user

    def _attach(
        self, user: User, row: Integration, cfg: OidcConfig, subject: str, email: str | None
    ) -> None:
        self.s.add(
            UserIdentity(
                user_id=user.id,
                provider_id=row.id,
                subject=subject,
                issuer=cfg.issuer,
                email=email,
                created_at=self.now(),
                last_login_at=self.now(),
            )
        )
        self.s.flush()

    def _sync_role(self, user: User, cfg: OidcConfig, groups: list[str]) -> None:
        """When the provider names admin groups, it decides the role at every sign-in."""
        if not cfg.admin_groups:
            return
        wanted = UserRole.ADMIN if set(groups) & set(cfg.admin_groups) else UserRole.MEMBER
        if user.role is wanted:
            return
        if wanted is UserRole.MEMBER and not user.disabled and self.repo.count_active_admins() <= 1:
            log.warning("kept %r an admin: they are the last one", user.username)
            return
        user.role = wanted
