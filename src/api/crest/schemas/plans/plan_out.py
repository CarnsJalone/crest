from datetime import datetime

from pydantic import BaseModel, Field

from crest.schemas.plans.plan_break import PlanBreak
from crest.schemas.plans.when import When


class PlanOut(BaseModel):
    id: str
    break_: PlanBreak | None = Field(serialization_alias="break")
    hour: int  # in the person's time zone
    due_at: datetime
    when: When
