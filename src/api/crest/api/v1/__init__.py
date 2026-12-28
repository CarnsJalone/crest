"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from crest.api.v1 import (
    auth,
    config,
    integrations,
    notes,
    plans,
    push,
    reports,
    sessions,
    shape,
    stats,
    support,
    users,
)
from crest.api.v1.deps import current_user, require_admin
from crest.services.errors import ServiceError

# Who may call a route is decided here, by the router it is mounted on, so a new route cannot
# forget to check. `test/api/test_access.py` lists every route and fails when one is not listed.
router = APIRouter(prefix="/api/v1")
router.include_router(auth.public)  # anyone
members = APIRouter(dependencies=[Depends(current_user)])  # anyone signed in
member_modules = (
    auth,
    config,
    integrations,
    notes,
    plans,
    push,
    reports,
    sessions,
    stats,
    support,
)
for module in member_modules:
    members.include_router(module.router)
router.include_router(members)
admins = APIRouter(dependencies=[Depends(require_admin)])  # admins only
for admin_router in (config.admin_router, auth.admin_router, shape.router, users.router):
    admins.include_router(admin_router)
router.include_router(admins)


HTTP_CODES = {404: "not_found", 405: "method_not_allowed"}


def _json(
    status: int, detail: str, code: str, extra: dict[str, object] | None = None
) -> JSONResponse:
    """The one error body: a message for logs, a stable `code` for clients (never shown as is)."""
    return JSONResponse(
        status_code=status, content={"detail": detail, "code": code, **(extra or {})}
    )


async def _service_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ServiceError)
    out = _json(exc.status_code, str(exc), exc.code, exc.extra)
    if exc.status_code == 429 and exc.extra and "retry_after" in exc.extra:
        out.headers["Retry-After"] = str(exc.extra["retry_after"])
    return out


async def _invalid_request(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    first = exc.errors()[0]
    where = ".".join(str(p) for p in first["loc"] if p not in ("body", "query", "path"))
    return _json(422, f"{where}: {first['msg']}" if where else first["msg"], "invalid")


async def _http_error(request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, StarletteHTTPException)
    return _json(exc.status_code, str(exc.detail), HTTP_CODES.get(exc.status_code, "error"))


def install(app: FastAPI) -> None:
    app.include_router(router)
    app.add_exception_handler(ServiceError, _service_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
    app.add_exception_handler(StarletteHTTPException, _http_error)
