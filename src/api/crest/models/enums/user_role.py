"""UserRole: what an account may do."""

from enum import StrEnum


class UserRole(StrEnum):
    ADMIN = "admin"  # shapes the shared library, manages accounts and sign-in
    MEMBER = "member"  # uses crest; has a private journal
