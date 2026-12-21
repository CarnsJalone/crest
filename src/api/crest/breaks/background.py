from datetime import timedelta
from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.config.model import DEFAULT_BACKGROUND_MINUTES
from crest.models.enums import BreakType


class BackgroundTask:
    """Go do it away from the screen. Timed: the app brings the person back when it ends."""

    type: ClassVar[BreakType] = BreakType.BACKGROUND_TASK
    available: ClassVar[bool] = True

    def start(self, ctx: BreakContext) -> BreakStart:
        minutes = ctx.brk.minutes or DEFAULT_BACKGROUND_MINUTES
        return BreakStart(ends_at=ctx.now + timedelta(minutes=minutes))
