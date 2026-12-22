"""Sign-in providers: the OIDC services people can use to sign in. Admins manage them here.

A provider is an `integration` row with `category="auth"` and no owner (it belongs to the whole
instance). Its client secret is stored but never returned.
"""

import logging
from collections.abc import Callable
from datetime import datetime
from typing import Any
from urllib.parse import urlencode

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from crest.auth.oidc.client import OidcClient
from crest.auth.oidc.config import OidcConfig, check_url
from crest.auth.oidc.errors import OidcError
from crest.integrations.base import secret_fields
from crest.models.auth_session import AuthSession
from crest.models.auth_settings import AuthSettings
from crest.models.base import utcnow
from crest.models.integration import Integration
from crest.models.user_identity import UserIdentity
from crest.repositories.users import UserRepo
from crest.schemas.integrations import TestOut
from crest.schemas.providers import (
    DiscoverOut,
    ProviderCreate,
    ProviderOut,
    ProviderUpdate,
)
from crest.services.errors import Invalid, NotFound, ReadOnly
from crest.services.integrations import merge_secrets, redact
from crest.settings import Settings

log = logging.getLogger("crest.auth")

AUTH = "auth"
OIDC = "oidc"
SECRETS = secret_fields(OidcConfig)


def parse_config(data: dict[str, Any]) -> OidcConfig:
    try:
        return OidcConfig.model_validate(data)
    except ValidationError as e:
        first = e.errors()[0]
        where = ".".join(str(p) for p in first["loc"])
        msg = first["msg"].removeprefix("Value error, ")
        raise Invalid(f"{where}: {msg}" if where and not msg.startswith(where) else msg) from e


def redirect_uri(base: str, provider_id: str) -> str:
    return f"{base.rstrip('/')}/api/v1/auth/oidc/{provider_id}/callback"


def split(text: str) -> list[str]:
    return [p.strip() for p in text.replace("\n", ",").split(",") if p.strip()]


class AuthProviderService:
    def __init__(
        self,
        db: Session,
        now: Callable[[], datetime] = utcnow,
        client: OidcClient | None = None,
    ):
        self.s, self.now = db, now
        self.client = client or OidcClient(now=now)
        self.users = UserRepo(db)

    # ---- reading -----------------------------------------------------------------------------

    def row(self, provider_id: str) -> Integration:
        row = self.s.get(Integration, provider_id)
        if row is None or row.category != AUTH or row.kind != OIDC:
            raise NotFound(f"provider {provider_id!r} not found")
        return row

    def enabled_row(self, provider_id: str) -> Integration:
        row = self.row(provider_id)
        if not row.enabled:
            raise NotFound(f"provider {provider_id!r} not found")
        return row

    def config_of(self, row: Integration) -> OidcConfig:
        return parse_config(row.config)

    def _linked(self, provider_id: str) -> int:
        return (
            self.s.scalar(
                select(func.count())
                .select_from(UserIdentity)
                .where(UserIdentity.provider_id == provider_id)
            )
            or 0
        )

    def out(self, row: Integration, base: str) -> ProviderOut:
        return ProviderOut(
            id=row.id,
            name=row.name,
            enabled=row.enabled,
            origin=row.origin,
            config=redact(row.config, SECRETS),
            redirect_uri=redirect_uri(base, row.id),
            linked_users=self._linked(row.id),
            created_at=row.created_at,
            updated_at=row.updated_at,
            last_test_at=row.last_test_at,
            last_error=row.last_error,
        )

    def items(self, base: str) -> list[ProviderOut]:
        rows = self.s.scalars(
            select(Integration)
            .where(Integration.category == AUTH)
            .order_by(Integration.created_at, Integration.id)
        )
        return [self.out(r, base) for r in rows]

    def get(self, provider_id: str, base: str) -> ProviderOut:
        return self.out(self.row(provider_id), base)

    # ---- writing (each is one commit) --------------------------------------------------------

    def _dump(self, cfg: OidcConfig) -> dict[str, Any]:
        return cfg.model_dump(mode="json", exclude_none=True)

    def create(self, data: ProviderCreate, base: str) -> ProviderOut:
        if self.s.get(Integration, data.id) is not None:
            raise Invalid(f"id: {data.id!r} is already used")
        cfg = parse_config(data.config)
        now = self.now()
        row = Integration(
            id=data.id,
            category=AUTH,
            kind=OIDC,
            name=data.name,
            enabled=data.enabled,
            user_id=None,
            origin="app",
            config=self._dump(cfg),
            created_at=now,
            updated_at=now,
        )
        self.s.add(row)
        self.s.commit()
        return self.out(row, base)

    def _editable(self, provider_id: str) -> Integration:
        row = self.row(provider_id)
        if row.origin == "env":
            raise ReadOnly("this provider is set by the server's environment (CREST_OIDC_*)")
        return row

    def update(self, provider_id: str, data: ProviderUpdate, base: str) -> ProviderOut:
        row = self._editable(provider_id)
        if data.name is not None:
            row.name = data.name
        if data.enabled is not None:
            row.enabled = data.enabled
        if data.config is not None:
            merged = merge_secrets(row.config, data.config, SECRETS)
            row.config = self._dump(parse_config(merged))
            row.last_error = None  # it was about the old settings
        row.updated_at = self.now()
        self._keep_a_way_in()
        self.s.commit()
        return self.out(row, base)

    def delete(self, provider_id: str) -> None:
        row = self._editable(provider_id)
        self.s.delete(row)
        self.s.flush()
        self._keep_a_way_in()
        self.s.commit()

    def _keep_a_way_in(self) -> None:
        """Without an enabled provider, password sign-in comes back on, so no one is locked out."""
        self.s.flush()
        if self.users.enabled_providers():
            return
        settings = self.s.get(AuthSettings, 1)
        if settings is not None and not settings.local_login:
            settings.local_login = True
            log.warning("the last sign-in provider is off; password sign-in is back on")

    # ---- trying one --------------------------------------------------------------------------

    def test(self, provider_id: str) -> TestOut:
        """Fetch the provider's setup document and keys. A failure is a result, not an error."""
        row = self.row(provider_id)
        try:
            self.client.check(self.config_of(row).issuer)
            row.last_error = None
        except OidcError as e:
            row.last_error = str(e)[:300]
        row.last_test_at = self.now()
        self.s.commit()
        return TestOut(ok=row.last_error is None, error=row.last_error)

    def discover(self, issuer: str) -> DiscoverOut:
        """For the form's Check button: what a provider says about itself, without saving."""
        try:
            check_url(issuer.strip(), "issuer")
            disc = self.client.discover(issuer.strip(), fresh=True)
        except ValueError as e:
            return DiscoverOut(ok=False, error=str(e))
        except OidcError as e:
            return DiscoverOut(ok=False, error=str(e))
        return DiscoverOut(
            ok=True,
            issuer=disc.issuer,
            authorization_endpoint=disc.authorization_endpoint,
            token_endpoint=disc.token_endpoint,
            userinfo_endpoint=disc.userinfo_endpoint,
            end_session_endpoint=disc.end_session_endpoint,
            pkce_s256=disc.pkce_s256,
            scopes_supported=disc.scopes,
            claims_supported=disc.claims,
        )

    # ---- the one defined by the environment --------------------------------------------------

    def sync_env(self, settings: Settings) -> None:
        """Make the provider CREST_OIDC_* describes, or switch it off when they are gone. A bad
        setting raises, so the server refuses to start and says why."""
        existing = self.s.get(Integration, settings.oidc_id)
        if not settings.oidc_env:
            for row in self.s.scalars(
                select(Integration).where(Integration.category == AUTH, Integration.origin == "env")
            ):
                if row.enabled:
                    row.enabled = False
                    log.warning("CREST_OIDC_* is gone; provider %r is switched off", row.id)
            self._keep_a_way_in()
            self.s.commit()
            return
        cfg = parse_config(
            {
                "issuer": settings.oidc_issuer,
                "client_id": settings.oidc_client_id,
                "client_secret": settings.oidc_client_secret,
                "token_auth_method": (
                    "client_secret_basic" if settings.oidc_client_secret else "none"
                ),
                "scopes": settings.oidc_scopes.split(),
                "groups_claim": settings.oidc_groups_claim or None,
                "allowed_groups": split(settings.oidc_allowed_groups),
                "admin_groups": split(settings.oidc_admin_groups),
                "auto_register": settings.oidc_auto_register,
            }
        )
        now = self.now()
        if existing is not None and (existing.category != AUTH or existing.origin != "env"):
            raise Invalid(
                f"CREST_OIDC_ID {settings.oidc_id!r} is already used by a provider made in the "
                "app; pick another id"
            )
        if existing is None:
            self.s.add(
                Integration(
                    id=settings.oidc_id,
                    category=AUTH,
                    kind=OIDC,
                    name=settings.oidc_name,
                    enabled=True,
                    user_id=None,
                    origin="env",
                    config=self._dump(cfg),
                    created_at=now,
                    updated_at=now,
                )
            )
        else:
            existing.name, existing.config = settings.oidc_name, self._dump(cfg)
            existing.enabled = True
            existing.updated_at = now
        self.s.commit()

    # ---- signing out of the provider too -----------------------------------------------------

    def end_session_url(self, ended: AuthSession | None, base: str) -> str | None:
        """Where to send the browser so the provider signs the person out as well, when the
        provider is set to do that."""
        if ended is None or ended.provider_id is None:
            return None
        row = self.s.get(Integration, ended.provider_id)
        if row is None or row.category != AUTH:
            return None
        cfg = self.config_of(row)
        if not cfg.end_provider_session:
            return None
        try:
            endpoint = self.client.discover(cfg.issuer).end_session_endpoint
        except OidcError:
            return None
        if endpoint is None:
            return None
        params = {
            "client_id": cfg.client_id,
            "post_logout_redirect_uri": f"{base.rstrip('/')}/login",
        }
        if ended.id_token:
            params["id_token_hint"] = ended.id_token
        sep = "&" if "?" in endpoint else "?"
        return endpoint + sep + urlencode(params)
