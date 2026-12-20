"""Service-layer errors. Adapters map them: HTTP status here, MCP errors later."""


class ServiceError(Exception):
    status_code = 400
    code = "error"  # stable machine-readable tag; the SPA branches on this, never on the message


class NotFound(ServiceError):
    status_code = 404
    code = "not_found"


class Conflict(ServiceError):
    status_code = 409
    code = "conflict"


class SessionClosed(Conflict):
    code = "session_closed"


class Invalid(ServiceError):
    status_code = 422
    code = "invalid"


def require[T](value: T | None, what: str) -> T:
    if value is None:
        raise NotFound(f"no {what} has been loaded")
    return value
