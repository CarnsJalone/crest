from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums import BreakType


class GuidedInstructions:
    """Read it, or follow its steps one at a time. Untimed."""

    type: ClassVar[BreakType] = BreakType.GUIDED_INSTRUCTIONS
    available: ClassVar[bool] = True

    def start(self, ctx: BreakContext) -> BreakStart:
        return BreakStart()
