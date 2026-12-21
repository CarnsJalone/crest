from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from crest.models.enums import (
    BreakResult,
    BreakType,
    CheckBackReason,
    EventTypeCode,
    SessionEntry,
    SessionOutcome,
)
from crest.schemas.config import Orm

Intensity = Annotated[int, Field(ge=1, le=10)]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=64)]
Text = Annotated[str, Field(min_length=1, max_length=2000)]


class SessionStart(BaseModel):
    entry: SessionEntry
    intensity_start: Intensity | None = None
    is_test: bool = False


class SessionUpdate(BaseModel):
    swell_id: Slug | None = None
    intensity_start: Intensity | None = None
    intensity_end: Intensity | None = None
    # A slip goes through POST .../slip so it always gets its Slip row and slip_logged event.
    outcome: Literal[SessionOutcome.RODE_IT_OUT] | None = None


class SessionOut(Orm):
    id: str
    started_at: datetime
    ended_at: datetime | None
    entry: SessionEntry
    intensity_start: int | None
    intensity_end: int | None
    outcome: SessionOutcome | None
    swell_id: str | None
    config_version_id: int
    is_test: bool


class OpenSessionOut(BaseModel):
    session: SessionOut | None
    check_back_due: bool  # open long enough that the app should ask about it first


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


class EventOut(Orm):
    id: int
    session_id: str
    ts: datetime
    type: str
    swell_id: str | None
    break_id: str | None
    principle_id: str | None
    payload: dict[str, object] | None


class BreakStartOut(BaseModel):
    break_id: str
    type: BreakType
    started_at: datetime
    ends_at: datetime | None  # a timed break (background task): when to bring the person back


class BreakFinishIn(BaseModel):
    result: BreakResult


class SlipIn(BaseModel):
    swell_id: Slug | None = None
    next_time_note: Text | None = None


class _RandomPick(BaseModel, extra="forbid", strict=True):
    candidates: int = Field(ge=1, le=500)


# Client-sent event types: payload model (None = no payload) and which reference is required.
EVENT_RULES: dict[EventTypeCode, tuple[type[BaseModel] | None, str]] = {
    EventTypeCode.BREAK_VIEWED: (None, "break_id"),
    EventTypeCode.RANDOM_PICK: (_RandomPick, "break_id"),
    EventTypeCode.PRINCIPLE_VIEWED: (None, "principle_id"),
}


MAX_SNOOZES = 3


class CheckBackOut(BaseModel):
    id: str
    session_id: str
    reason: CheckBackReason
    break_id: str | None
    due_at: datetime
    snoozes: int
    can_snooze: bool
    url: str  # where answering it happens, inside the app


class SnoozeIn(BaseModel):
    minutes: Literal[3, 5, 10] = 5
