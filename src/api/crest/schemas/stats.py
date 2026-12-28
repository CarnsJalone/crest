from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome

Bucket = Literal["day", "week", "month"]


class RangeCounts(BaseModel):
    cravings: int
    ridden: int
    slipped: int
    checkins: int


class SummaryOut(BaseModel):
    waves_ridden_total: int  # the headline: urges outlasted
    waves_ridden_week: int  # since Monday, profile timezone
    cravings_total: int
    checkins_total: int
    slips_total: int
    avg_intensity_drop: float | None
    last_slip_at: datetime | None
    days_since_last_slip: int | None  # optional secondary metric
    range: RangeCounts  # the requested date range; every field above is all-time


class DayCount(BaseModel):
    date: date
    cravings: int
    ridden: int
    slipped: int


class HeatmapOut(BaseModel):
    days: list[DayCount]


class HourlyOut(BaseModel):
    counts: list[list[int]]  # [weekday 0=Mon][hour 0-23], cravings started


class TrendBucket(RangeCounts):
    start: date  # first day of the bucket (Monday for weeks, the 1st for months)


class TrendOut(BaseModel):
    bucket: Bucket
    buckets: list[TrendBucket]  # every bucket in the range, empty ones included


class CrestPoint(BaseModel):
    start: date
    n: int
    avg_start: float | None
    avg_end: float | None


class CrestOut(BaseModel):
    n: int
    avg_start: float | None
    avg_end: float | None
    bucket: Bucket
    series: list[CrestPoint]


class OutcomesOut(BaseModel):
    rode_it_out: int
    slipped: int
    abandoned: int
    open: int


class ItemRate(BaseModel):
    id: str
    name: str
    count: int
    rode_it_out: int
    rate: float | None  # rode_it_out / closed (ridden or slipped)


class RatesOut(BaseModel):
    items: list[ItemRate]


class IdName(BaseModel):
    id: str
    name: str


class HistoryItem(BaseModel):
    id: str
    started_at: datetime
    kind: SessionEntry
    swell: IdName | None
    outcome: SessionOutcome | None
    intensity_start: int | None
    intensity_end: int | None
    breaks: list[IdName]  # breaks viewed, in order, once each


class HistoryOut(BaseModel):
    items: list[HistoryItem]
    next_cursor: str | None  # pass as `cursor` for the next page; None at the end
