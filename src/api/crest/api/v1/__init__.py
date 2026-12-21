"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from crest.api.v1 import config, integrations, push, sessions, shape, stats
from crest.services.errors import ServiceError

router = APIRouter(prefix="/api/v1")
for module in (config, integrations, push, sessions, shape, stats):
    router.include_router(module.router)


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
    return _json(exc.status_code, str(exc), exc.code, exc.extra)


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
