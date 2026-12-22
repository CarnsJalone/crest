"""Request and response bodies for managing accounts (admins)."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field

from crest.models.enums.user_role import UserRole


class UserOut(BaseModel):
    id: str
    username: str
    display_name: str
    email: str | None = None
    role: UserRole
    timezone: str
    disabled: bool
    has_password: bool
    sign_in_methods: list[str]  # "password" and the name of each connected provider
    created_at: datetime
    last_login_at: datetime | None = None


class UserCreate(BaseModel):
    username: Annotated[str, Field(max_length=64)]
    display_name: Annotated[str, Field(max_length=64)] | None = None
    email: Annotated[str, Field(max_length=254)] | None = None
    role: UserRole = UserRole.MEMBER
    timezone: Annotated[str, Field(max_length=64)] | None = None
    # Left out, the account has no password and signs in through a provider.
    password: Annotated[str, Field(max_length=1024)] | None = None


class UserUpdate(BaseModel):
    display_name: Annotated[str, Field(max_length=64)] | None = None
    email: Annotated[str, Field(max_length=254)] | None = None
    role: UserRole | None = None
    timezone: Annotated[str, Field(max_length=64)] | None = None
    disabled: bool | None = None


class PasswordSet(BaseModel):
    password: Annotated[str, Field(max_length=1024)]
