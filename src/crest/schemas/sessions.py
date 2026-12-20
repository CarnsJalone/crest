from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field

from crest.models.enums import EventTypeCode, SessionEntry, SessionOutcome
from crest.schemas.flow import Orm

Intensity = Annotated[int, Field(ge=1, le=10)]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=64)]
Text = Annotated[str, Field(min_length=1, max_length=2000)]


class SessionStart(BaseModel):
    entry: SessionEntry
    intensity_start: Intensity | None = None
    is_test: bool = False


class SessionUpdate(BaseModel):
    trigger_node_id: Slug | None = None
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
    trigger_node_id: str | None
    flow_version_id: int
    is_test: bool


class OpenSessionOut(BaseModel):
    session: SessionOut | None
    check_back_due: bool  # open long enough that the app should ask about it first


class EventIn(BaseModel):
    type: Literal[
        EventTypeCode.NODE_VIEWED,
        EventTypeCode.ACTION_CHOSEN,
        EventTypeCode.RANDOM_PICK,
        EventTypeCode.TIMER_STARTED,
        EventTypeCode.TIMER_COMPLETED,
        EventTypeCode.REASON_VIEWED,
    ]
    node_id: Slug | None = None
    payload: dict[str, object] | None = None


class EventOut(Orm):
    id: int
    session_id: str
    ts: datetime
    type: str
    node_id: str | None
    payload: dict[str, object] | None


class HaltIn(BaseModel):
    hungry: bool = False
    angry: bool = False
    lonely: bool = False
    tired: bool = False
    note: Text | None = None


class NoteIn(BaseModel):
    body: Text
    node_id: Slug | None = None


class SlipIn(BaseModel):
    trigger_node_id: Slug | None = None
    skipped_step_node_id: Slug | None = None
    next_time_note: Text | None = None


class CounterMarkIn(BaseModel):
    session_id: str | None = None
    ts: datetime | None = None  # backdating; defaults to now


class CounterMarkOut(Orm):
    id: int
    counter: str
    ts: datetime
    session_id: str | None


class CreatedOut(BaseModel):
    id: int | str
