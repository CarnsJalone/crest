"""Liveness / readiness. Readiness = migrations ran and a valid config is synced."""

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel

router = APIRouter(tags=["ops"])


class HealthOut(BaseModel):
    status: str


@router.get("/health", response_model=HealthOut)
def health() -> HealthOut:
    return HealthOut(status="ok")


@router.get("/ready", response_model=HealthOut)
def ready(request: Request, response: Response) -> HealthOut:
    if getattr(request.app.state, "ready", False):
        return HealthOut(status="ready")
    response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return HealthOut(status="starting")
