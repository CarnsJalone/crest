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


class Invalid(ServiceError):
    status_code = 422
    code = "invalid"


class ReadOnly(Conflict):
    """The item comes from the config files, or saving is switched off on this server."""

    code = "read_only"


class InUse(Conflict):
    code = "in_use"

    def __init__(self, message: str, referrers: list[str]):
        super().__init__(message)
        self.extra = {"referrers": referrers}


def require[T](value: T | None, what: str) -> T:
    if value is None:
        raise NotFound(f"no {what} has been loaded")
    return value
