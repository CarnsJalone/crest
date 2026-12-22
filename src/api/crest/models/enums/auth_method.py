"""AuthMethod: how a sign-in session was started."""

from enum import StrEnum


class AuthMethod(StrEnum):
    PASSWORD = "password"
    OIDC = "oidc"
