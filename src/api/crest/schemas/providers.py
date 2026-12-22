"""Request and response bodies for sign-in providers (admins)."""

from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field


class ProviderOut(BaseModel):
    id: str
    name: str
    enabled: bool
    origin: str  # "app" (made here) or "env" (set by CREST_OIDC_*, read-only)
    config: dict[str, Any]  # the client secret is shown as "********"
    redirect_uri: str  # what to register at the provider
    linked_users: int
    created_at: datetime
    updated_at: datetime
    last_test_at: datetime | None = None
    last_error: str | None = None


class ProviderCreate(BaseModel):
    id: Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=32)]
    name: Annotated[str, Field(min_length=1, max_length=100)]
    enabled: bool = True
    config: dict[str, Any]


class ProviderUpdate(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=100)] | None = None
    enabled: bool | None = None
    # A secret sent back as "********" (or left out) keeps what is saved.
    config: dict[str, Any] | None = None


class DiscoverIn(BaseModel):
    issuer: Annotated[str, Field(min_length=1, max_length=500)]


class DiscoverOut(BaseModel):
    """What a provider's setup document says. A failure is a result, not an error."""

    ok: bool
    error: str | None = None
    issuer: str | None = None
    authorization_endpoint: str | None = None
    token_endpoint: str | None = None
    userinfo_endpoint: str | None = None
    end_session_endpoint: str | None = None
    pkce_s256: bool = False
    scopes_supported: list[str] = []
    claims_supported: list[str] = []
