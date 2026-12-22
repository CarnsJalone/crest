"""Request and response bodies for signing in, the signed-in account, and sign-in settings."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field

from crest.models.enums.auth_method import AuthMethod
from crest.models.enums.user_role import UserRole


class ProviderButton(BaseModel):
    id: str
    name: str
    button_label: str


class AuthStatusOut(BaseModel):
    """All the sign-in page needs, before anyone is signed in."""

    setup_required: bool
    local_login: bool
    providers: list[ProviderButton]


class SetupIn(BaseModel):
    username: Annotated[str, Field(max_length=64)]
    password: Annotated[str, Field(max_length=1024)]
    display_name: Annotated[str, Field(max_length=64)] | None = None
    timezone: Annotated[str, Field(max_length=64)] | None = None


class LoginIn(BaseModel):
    username: Annotated[str, Field(max_length=64)]
    password: Annotated[str, Field(max_length=1024)]


class IdentityOut(BaseModel):
    id: str
    provider_id: str
    provider_name: str
    email: str | None = None
    last_login_at: datetime | None = None


class MeOut(BaseModel):
    id: str
    username: str
    display_name: str
    email: str | None = None
    role: UserRole
    timezone: str
    has_password: bool
    identities: list[IdentityOut]


class MeUpdate(BaseModel):
    display_name: Annotated[str, Field(max_length=64)] | None = None
    timezone: Annotated[str, Field(max_length=64)] | None = None


class PasswordChange(BaseModel):
    current: Annotated[str, Field(max_length=1024)] | None = None
    new: Annotated[str, Field(max_length=1024)]


class DeviceOut(BaseModel):
    id: str
    label: str
    method: AuthMethod
    created_at: datetime
    last_seen_at: datetime
    current: bool


class LogoutOut(BaseModel):
    redirect: str | None = None


class AuthSettingsOut(BaseModel):
    local_login: bool


class AuthSettingsUpdate(BaseModel):
    local_login: bool
