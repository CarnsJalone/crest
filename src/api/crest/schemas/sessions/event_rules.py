from pydantic import BaseModel, Field

from crest.models.enums.event_type_code import EventTypeCode


class _RandomPick(BaseModel, extra="forbid", strict=True):
    candidates: int = Field(ge=1, le=500)


# Client-sent event types: payload model (None = no payload) and which reference is required.
EVENT_RULES: dict[EventTypeCode, tuple[type[BaseModel] | None, str]] = {
    EventTypeCode.BREAK_VIEWED: (None, "break_id"),
    EventTypeCode.RANDOM_PICK: (_RandomPick, "break_id"),
    EventTypeCode.PRINCIPLE_VIEWED: (None, "principle_id"),
}
