from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums.break_type import BreakType


class BackgroundTask:
    """Go do it away from the screen; the timer brings you back."""

    type: ClassVar[BreakType] = BreakType.BACKGROUND_TASK
    available: ClassVar[bool] = True
    authorable: ClassVar[bool] = True
    default_start_label: ClassVar[str] = "Start"
    default_done_label: ClassVar[str] = "I'm back"

    def start(self, ctx: BreakContext) -> BreakStart:
        return BreakStart()
