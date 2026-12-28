from datetime import date

from pydantic import BaseModel

from crest.schemas.reports.clear_days import ClearDays
from crest.schemas.reports.comparison_out import ComparisonOut
from crest.schemas.reports.eased_break import EasedBreak
from crest.schemas.reports.growth_point import GrowthPoint


class OverviewOut(BaseModel):
    ridden_total: int
    since: date | None  # the day of the first ridden wave
    growth: list[GrowthPoint]
    comparison: ComparisonOut | None
    first_days: bool  # too early to compare
    recent: ClearDays
    earlier: ClearDays | None
    suggestion: EasedBreak | None
    days_since_last_slip: int | None  # only when the person switched the count on
