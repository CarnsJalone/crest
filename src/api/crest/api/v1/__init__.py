"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from api.crest.api.v1 import sessions, stats
from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from api.crest.api.v1 import config
from api.crest.services.errors import ServiceError

router = APIRouter(prefix="/api/v1")
for module in (config, sessions, stats):
    router.include_router(module.router)


# Pages never show internal messages: warm, generic copy by status.
WARM = {
    404: "We couldn't find that page.",
    405: "That isn't something this page can do.",
}
WARM_DEFAULT = "That step already happened or didn't fit. Let's start fresh."


def _html_error(status: int) -> HTMLResponse:
    from api.crest.web import render  # the HTML adapter gets a page, not JSON

    return HTMLResponse(
        render("pages.Error", message=WARM.get(status, WARM_DEFAULT)), status_code=status
    )


def _is_api(request: Request) -> bool:
    return request.url.path == "/api" or request.url.path.startswith("/api/")


HTTP_CODES = {404: "not_found", 405: "method_not_allowed"}


def _json(status: int, detail: str, code: str) -> JSONResponse:
    """The one API error body: a message for logs, a stable `code` for clients."""
    return JSONResponse(status_code=status, content={"detail": detail, "code": code})


async def _service_error(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    assert isinstance(exc, ServiceError)
    if _is_api(request):
        return _json(exc.status_code, str(exc), exc.code)
    return _html_error(exc.status_code)


async def _invalid_request(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    assert isinstance(exc, RequestValidationError)
    if _is_api(request):
        first = exc.errors()[0]
        where = ".".join(str(p) for p in first["loc"] if p not in ("body", "query", "path"))
        return _json(422, f"{where}: {first['msg']}" if where else first["msg"], "invalid")
    return _html_error(422)


async def _http_error(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    assert isinstance(exc, StarletteHTTPException)
    if _is_api(request) or request.url.path.startswith(("/static/", "/metrics")):
        return _json(exc.status_code, str(exc.detail), HTTP_CODES.get(exc.status_code, "error"))
    return _html_error(exc.status_code)


def install(app: FastAPI) -> None:
    app.include_router(router)
    app.add_exception_handler(ServiceError, _service_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
    app.add_exception_handler(StarletteHTTPException, _http_error)
