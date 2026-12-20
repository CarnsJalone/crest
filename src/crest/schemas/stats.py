from datetime import date, datetime

from pydantic import BaseModel


class SummaryOut(BaseModel):
    waves_ridden_total: int  # the headline: urges outlasted
    waves_ridden_week: int  # since Monday, profile timezone
    cravings_total: int
    checkins_total: int
    slips_total: int
    avg_intensity_drop: float | None
    last_slip_at: datetime | None
    days_since_last_slip: int | None  # optional secondary metric


class DayCount(BaseModel):
    date: date
    cravings: int
    ridden: int


class HeatmapOut(BaseModel):
    days: list[DayCount]


class HourlyOut(BaseModel):
    counts: list[list[int]]  # [weekday 0=Mon][hour 0-23], cravings started


class CrestOut(BaseModel):
    n: int
    avg_start: float | None
    avg_end: float | None


class NodeRate(BaseModel):
    node_id: str
    title: str
    count: int
    rode_it_out: int
    rate: float | None  # rode_it_out / closed (ridden or slipped)


class RatesOut(BaseModel):
    items: list[NodeRate]


class HaltOut(BaseModel):
    n: int
    hungry: int
    angry: int
    lonely: int
    tired: int
