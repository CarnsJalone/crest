from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums.break_type import BreakType


class TrustedContactBreak:
    """Text someone you chose. The app opens the texting app; the server sends nothing."""

    type: ClassVar[BreakType] = BreakType.TRUSTED_CONTACT
    available: ClassVar[bool] = True
    authorable: ClassVar[bool] = False  # offered by the Support page, not made in Shape
    default_start_label: ClassVar[str] = "Text"
    default_done_label: ClassVar[str] = "I reached out"

    def start(self, ctx: BreakContext) -> BreakStart:
        return BreakStart()
