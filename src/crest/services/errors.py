"""Service-layer errors. Adapters map them: HTTP status here, MCP errors later."""


class ServiceError(Exception):
    status_code = 400


class NotFound(ServiceError):
    status_code = 404


class Conflict(ServiceError):
    status_code = 409


class Invalid(ServiceError):
    status_code = 422


def require[T](value: T | None, what: str) -> T:
    if value is None:
        raise NotFound(f"no {what} has been loaded")
    return value
