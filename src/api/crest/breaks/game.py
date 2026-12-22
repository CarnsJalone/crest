from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums.break_type import BreakType
from crest.services.errors import Invalid


class Game:
    """A short visual game. Not built yet: the config refuses game breaks until it is."""

    type: ClassVar[BreakType] = BreakType.GAME
    available: ClassVar[bool] = False
    default_start_label: ClassVar[str] = "Start"
    default_done_label: ClassVar[str] = "Done"

    def start(self, ctx: BreakContext) -> BreakStart:
        raise Invalid("game breaks are not available yet")
