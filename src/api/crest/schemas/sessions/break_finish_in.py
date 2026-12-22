from typing import Literal

from pydantic import BaseModel

from crest.models.enums.break_result import BreakResult


class BreakFinishIn(BaseModel):
    result: Literal[BreakResult.DONE, BreakResult.STOPPED] = BreakResult.DONE
