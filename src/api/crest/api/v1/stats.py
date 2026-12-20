from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from api.crest.api.v1.deps import Stats
from api.crest.schemas.stats import (
    Bucket,
    CrestOut,
    HeatmapOut,
    HourlyOut,
    OutcomesOut,
    RatesOut,
    SummaryOut,
    TrendOut,
)
from api.crest.services.stats import DateRange

router = APIRouter(prefix="/stats", tags=["stats"])


def date_range(
    svc: Stats,
    from_: Annotated[date | None, Query(alias="from")] = None,
    to: date | None = None,
) -> DateRange:
    """Common `from` / `to` (inclusive dates, profile timezone). Default: the last 90 days."""
    return svc.window(from_, to)


Range = Annotated[DateRange, Depends(date_range)]
BucketQ = Annotated[Bucket, Query()]


@router.get("/summary", response_model=SummaryOut)
def summary(svc: Stats, window: Range) -> SummaryOut:
    """All-time totals, plus `range` counts for the requested dates."""
    return svc.summary(window)


@router.get("/trend", response_model=TrendOut)
def trend(svc: Stats, window: Range, bucket: BucketQ = "week") -> TrendOut:
    return svc.trend(window, bucket)


@router.get("/outcomes", response_model=OutcomesOut)
def outcomes(svc: Stats, window: Range) -> OutcomesOut:
    return svc.outcomes(window)


@router.get("/heatmap", response_model=HeatmapOut)
def heatmap(svc: Stats, window: Range) -> HeatmapOut:
    return svc.heatmap(window)


@router.get("/hourly", response_model=HourlyOut)
def hourly(svc: Stats, window: Range) -> HourlyOut:
    return svc.hourly(window)


@router.get("/crest", response_model=CrestOut)
def crest(svc: Stats, window: Range, bucket: BucketQ = "week") -> CrestOut:
    return svc.crest(window, bucket)


@router.get("/swells", response_model=RatesOut)
def swells(svc: Stats, window: Range) -> RatesOut:
    return svc.swells(window)


@router.get("/breaks", response_model=RatesOut)
def breaks(svc: Stats, window: Range) -> RatesOut:
    return svc.breaks(window)
