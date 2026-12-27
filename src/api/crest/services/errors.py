"""Service-layer errors. Adapters map them: HTTP status here, MCP errors later."""


class ServiceError(Exception):
    status_code = 400
    code = "error"  # stable machine-readable tag; the SPA branches on this, never on the message
    extra: dict[str, object] | None = None  # merged into the error body (e.g. `issues`)


class NotFound(ServiceError):
    status_code = 404
    code = "not_found"


class Conflict(ServiceError):
    status_code = 409
    code = "conflict"


class SessionClosed(Conflict):
    code = "session_closed"


class BreakActive(Conflict):
    """A break is already running on this wave, so no other one can start."""

    code = "break_active"

    def __init__(self, message: str, break_id: str):
        super().__init__(message)
        self.extra = {"break_id": break_id}


class NoActiveBreak(Conflict):
    code = "no_active_break"


class NotRidden(Conflict):
    """A note is saved from the ridden page, so the wave must have been ridden out."""

    code = "not_ridden"


class Invalid(ServiceError):
    status_code = 422
    code = "invalid"


class ContactLimit(Conflict):
    code = "contact_limit"


class ReadOnly(Conflict):
    """The item comes from the config files, or saving is switched off on this server."""

    code = "read_only"


class InUse(Conflict):
    code = "in_use"

    def __init__(self, message: str, referrers: list[str]):
        super().__init__(message)
        self.extra = {"referrers": referrers}


class Unauthenticated(ServiceError):
    status_code = 401
    code = "unauthenticated"


class BadCredentials(ServiceError):
    status_code = 401
    code = "bad_credentials"


class Forbidden(ServiceError):
    status_code = 403
    code = "forbidden"


class AccountDisabled(Forbidden):
    code = "account_disabled"


class LocalLoginOff(Forbidden):
    code = "local_login_off"


class SignInRefused(Forbidden):
    """The OIDC rules (groups, sign-up, username) said no. `reason` says which rule."""

    code = "sign_in_refused"

    def __init__(self, message: str, reason: str):
        super().__init__(message)
        self.extra = {"reason": reason}


class TooManyAttempts(ServiceError):
    status_code = 429
    code = "too_many_attempts"

    def __init__(self, message: str, retry_after: int):
        super().__init__(message)
        self.extra = {"retry_after": retry_after}


class SetupDone(Conflict):
    code = "setup_done"


class LastAdmin(Conflict):
    code = "last_admin"


class UsernameTaken(Conflict):
    code = "username_taken"


def require[T](value: T | None, what: str) -> T:
    if value is None:
        raise NotFound(f"no {what} has been loaded")
    return value
