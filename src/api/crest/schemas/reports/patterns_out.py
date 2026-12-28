from pydantic import BaseModel

from crest.schemas.plans.plan_out import PlanOut
from crest.schemas.reports.next_check import NextCheck
from crest.schemas.reports.part_count import PartCount
from crest.schemas.reports.part_name import PartName
from crest.schemas.reports.ranked_break import RankedBreak
from crest.schemas.reports.swell_count import SwellCount


class PatternsOut(BaseModel):
    total: int  # cravings in the last 90 days
    parts: list[PartCount]  # always five, morning first
    top_part: PartName | None
    swells: list[SwellCount]  # most first
    top_swell: SwellCount | None
    hours: list[list[int]]  # [weekday 0=Mon][hour 0-23]
    plan: PlanOut | None
    next_check: NextCheck | None
    plan_choices: list[RankedBreak]  # startable, best first, at most three
