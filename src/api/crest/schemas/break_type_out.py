from pydantic import BaseModel

from crest.models.enums.break_type import BreakType


class BreakTypeOut(BaseModel):
    """What a break type brings by default, so editors can show it as a placeholder."""

    type: BreakType
    start_label: str
    done_label: str
