"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from fastapi import APIRouter, FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from crest.api.v1 import config, sessions, stats
from crest.services.errors import ServiceError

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
    from crest.web import render  # the HTML adapter gets a page, not JSON

    return HTMLResponse(
        render("pages.Error", message=WARM.get(status, WARM_DEFAULT)), status_code=status
    )


def _is_api(request: Request) -> bool:
    return request.url.path.startswith("/api/")


async def _service_error(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    assert isinstance(exc, ServiceError)
    if _is_api(request):
        return JSONResponse(status_code=exc.status_code, content={"detail": str(exc)})
    return _html_error(exc.status_code)


async def _invalid_request(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    if _is_api(request):
        return await request_validation_exception_handler(request, exc)  # type: ignore[arg-type]
    return _html_error(422)


async def _http_error(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    assert isinstance(exc, StarletteHTTPException)
    if _is_api(request) or request.url.path.startswith(("/static/", "/metrics")):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})
    return _html_error(exc.status_code)


def install(app: FastAPI) -> None:
    app.include_router(router)
    app.add_exception_handler(ServiceError, _service_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
    app.add_exception_handler(StarletteHTTPException, _http_error)
