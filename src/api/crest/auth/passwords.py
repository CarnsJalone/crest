"""Password hashing (Argon2id) and the rules a new password must meet."""

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from crest.services.errors import Invalid
from crest.settings import Settings

MIN_LENGTH = 8
MAX_LENGTH = 256


def validate_password(password: str) -> None:
    """Length only (NIST 800-63B): no composition rules, nothing is stripped."""
    if len(password) < MIN_LENGTH:
        raise Invalid(f"password: use at least {MIN_LENGTH} characters")
    if len(password) > MAX_LENGTH:
        raise Invalid(f"password: use at most {MAX_LENGTH} characters")
    if not password.strip():
        raise Invalid("password: use more than spaces")


class Hasher:
    """Argon2id with the library defaults (RFC 9106), or cheap parameters in tests."""

    def __init__(self, fast: bool = False):
        self._ph = (
            PasswordHasher(time_cost=1, memory_cost=8, parallelism=1)
            if fast
            else (PasswordHasher())
        )
        # A hash to verify against when the username is unknown, so a missing account costs the
        # same time as a wrong password.
        self.dummy = self._ph.hash("crest-no-such-account")

    def hash(self, password: str) -> str:
        return self._ph.hash(password)

    def verify(self, stored: str, password: str) -> bool:
        try:
            return self._ph.verify(stored, password)
        except (VerificationError, InvalidHashError):
            return False

    def needs_rehash(self, stored: str) -> bool:
        return self._ph.check_needs_rehash(stored)


def make_hasher(settings: Settings) -> Hasher:
    return Hasher(fast=settings.password_hash_fast)
