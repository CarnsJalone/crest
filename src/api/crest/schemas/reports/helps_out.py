from pydantic import BaseModel

from crest.schemas.reports.eased_break import EasedBreak
from crest.schemas.reports.learning_break import LearningBreak
from crest.schemas.reports.ranked_break import RankedBreak


class HelpsOut(BaseModel):
    ranked: list[RankedBreak]  # best first
    learning: list[LearningBreak]  # most runs first
    best: EasedBreak | None
    first_break_id: str | None
    notes: int  # next-time notes this person has left
