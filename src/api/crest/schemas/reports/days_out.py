from pydantic import BaseModel

from crest.schemas.stats import DayCount


class DaysOut(BaseModel):
    days: list[DayCount]  # oldest first, every day up to today
