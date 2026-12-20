"""JSON API v1: thin routes over the service layer. Mounted at /api/v1."""

from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse

from crest.api.v1 import flow, rules, sessions, stats
from crest.services.errors import ServiceError

router = APIRouter(prefix="/api/v1")
for module in (flow, sessions, rules, stats):
    router.include_router(module.router)


async def _service_error(_: Request, exc: Exception) -> JSONResponse:
    status = exc.status_code if isinstance(exc, ServiceError) else 500
    return JSONResponse(status_code=status, content={"detail": str(exc)})


def install(app: FastAPI) -> None:
    app.include_router(router)
    app.add_exception_handler(ServiceError, _service_error)
