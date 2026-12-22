from typing import Literal

from pydantic import BaseModel

from crest.models.enums.event_type_code import EventTypeCode
from crest.schemas.types import Slug


class EventIn(BaseModel):
    type: Literal[
        EventTypeCode.BREAK_VIEWED,
        EventTypeCode.RANDOM_PICK,
        EventTypeCode.PRINCIPLE_VIEWED,
    ]
    break_id: Slug | None = None
    principle_id: Slug | None = None
    payload: dict[str, object] | None = None
    # Skip the write when it repeats the session's latest event (reloads, back/forward).
    once: bool = False
