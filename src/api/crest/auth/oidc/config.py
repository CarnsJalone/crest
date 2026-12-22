"""The settings of one OIDC provider, as an admin enters them."""

from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

LOCAL_HOSTS = {"localhost", "127.0.0.1", "[::1]", "::1"}
SLUG = r"^[a-z0-9]+(-[a-z0-9]+)*$"
PROVIDER_ID_MAX = 32


def check_url(value: str, what: str) -> str:
    """https, or http only for the machine itself (dev, tests)."""
    parts = urlsplit(value)
    try:
        parts.port  # noqa: B018  (reading it is what checks it)
    except ValueError as e:
        raise ValueError(f"{what}: that port is not valid") from e
    local = (parts.hostname or "") in LOCAL_HOSTS
    if parts.scheme not in ("https", "http") or not parts.hostname:
        raise ValueError(f"{what}: use an address like https://auth.example.org")
    if parts.scheme == "http" and not local:
        raise ValueError(f"{what}: use https (http is only allowed for localhost)")
    if parts.username or parts.password or parts.fragment:
        raise ValueError(f"{what}: leave out any login or # part")
    return value


class OidcConfig(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    issuer: Annotated[str, Field(min_length=1, max_length=500)]
    client_id: Annotated[str, Field(min_length=1, max_length=255)]
    client_secret: Annotated[str, Field(max_length=1024)] | None = Field(
        default=None, json_schema_extra={"secret": True}
    )
    token_auth_method: Literal["client_secret_basic", "client_secret_post", "none"] = (
        "client_secret_basic"
    )
    scopes: Annotated[list[str], Field(min_length=1, max_length=20)] = [
        "openid",
        "profile",
        "email",
        "groups",
    ]
    username_claim: Annotated[str, Field(min_length=1, max_length=100)] = "preferred_username"
    display_name_claim: Annotated[str, Field(min_length=1, max_length=100)] = "name"
    email_claim: Annotated[str, Field(min_length=1, max_length=100)] = "email"
    # A dotted path reaches into a nested claim, e.g. `realm_access.roles` on Keycloak.
    groups_claim: Annotated[str, Field(max_length=100)] | None = "groups"
    allowed_groups: Annotated[list[str], Field(max_length=50)] = []
    admin_groups: Annotated[list[str], Field(max_length=50)] = []
    auto_register: bool = True
    link_by_email: bool = False
    end_provider_session: bool = False
    button_label: Annotated[str, Field(max_length=60)] | None = None

    @field_validator("issuer")
    @classmethod
    def _issuer(cls, v: str) -> str:
        return check_url(v, "issuer")

    @field_validator("scopes")
    @classmethod
    def _scopes(cls, v: list[str]) -> list[str]:
        out = [s.strip() for s in v if s.strip()]
        if "openid" not in out:
            raise ValueError("scopes: must include openid")
        return list(dict.fromkeys(out))

    @field_validator("allowed_groups", "admin_groups")
    @classmethod
    def _groups(cls, v: list[str]) -> list[str]:
        return [g.strip() for g in v if g.strip()]

    @field_validator("client_secret")
    @classmethod
    def _secret(cls, v: str | None) -> str | None:
        return v or None

    @model_validator(mode="after")
    def _fits(self) -> "OidcConfig":
        if self.token_auth_method != "none" and not self.client_secret:
            raise ValueError(
                "client_secret: needed unless the provider's client is public "
                "(then set token_auth_method to none)"
            )
        if (self.allowed_groups or self.admin_groups) and not self.groups_claim:
            raise ValueError("groups_claim: name the claim that holds a person's groups")
        return self
