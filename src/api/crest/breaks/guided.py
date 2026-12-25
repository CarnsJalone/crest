from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums.break_type import BreakType


class GuidedInstructions:
    """Read it, or follow its steps one at a time (the steps run inside the timed break)."""

    type: ClassVar[BreakType] = BreakType.GUIDED_INSTRUCTIONS
    available: ClassVar[bool] = True
    authorable: ClassVar[bool] = True
    default_start_label: ClassVar[str] = "Start"
    default_done_label: ClassVar[str] = "Done"

    def start(self, ctx: BreakContext) -> BreakStart:
        return BreakStart()
