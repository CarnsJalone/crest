"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from fastapi import APIRouter, FastAPI, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import HTMLResponse, JSONResponse

from crest.api.v1 import flow, rules, sessions, stats
from crest.services.errors import ServiceError

router = APIRouter(prefix="/api/v1")
for module in (flow, sessions, rules, stats):
    router.include_router(module.router)


async def _service_error(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    status = exc.status_code if isinstance(exc, ServiceError) else 500
    if request.url.path.startswith("/api/"):
        return JSONResponse(status_code=status, content={"detail": str(exc)})
    from crest.web import render  # the HTML adapter gets a page, not JSON

    return HTMLResponse(render("pages.Error", message=str(exc)), status_code=status)


async def _invalid_request(request: Request, exc: Exception) -> JSONResponse | HTMLResponse:
    if request.url.path.startswith("/api/"):
        return await request_validation_exception_handler(request, exc)  # type: ignore[arg-type]
    from crest.web import render

    return HTMLResponse(
        render("pages.Error", message="That link or form didn't look right."), status_code=422
    )


def install(app: FastAPI) -> None:
    app.include_router(router)
    app.add_exception_handler(ServiceError, _service_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
