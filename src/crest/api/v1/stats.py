from typing import Annotated

from fastapi import APIRouter, Query

from crest.api.v1.deps import Stats
from crest.schemas.stats import CrestOut, HaltOut, HeatmapOut, HourlyOut, RatesOut, SummaryOut

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/summary", response_model=SummaryOut)
def summary(svc: Stats) -> SummaryOut:
    return svc.summary()


@router.get("/heatmap", response_model=HeatmapOut)
def heatmap(svc: Stats, days: Annotated[int, Query(ge=1, le=366)] = 84) -> HeatmapOut:
    return svc.heatmap(days)


@router.get("/hourly", response_model=HourlyOut)
def hourly(svc: Stats) -> HourlyOut:
    return svc.hourly()


@router.get("/crest", response_model=CrestOut)
def crest(svc: Stats) -> CrestOut:
    return svc.crest()


@router.get("/triggers", response_model=RatesOut)
def triggers(svc: Stats) -> RatesOut:
    return svc.triggers()


@router.get("/actions", response_model=RatesOut)
def actions(svc: Stats) -> RatesOut:
    return svc.actions()


@router.get("/halt", response_model=HaltOut)
def halt(svc: Stats) -> HaltOut:
    return svc.halt()
