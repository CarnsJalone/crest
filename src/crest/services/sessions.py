"""Sessions: check-ins, craving sessions and everything recorded inside them.

Each write method is one unit of work and commits. Journal/note bodies are never logged.
"""

from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import EventTypeCode, SessionEntry, SessionOutcome
from crest.repositories.flow import FlowRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.sessions import (
    EventIn,
    EventOut,
    HaltIn,
    NoteIn,
    OpenSessionOut,
    SessionOut,
    SessionStart,
    SessionUpdate,
    SlipIn,
)
from crest.services.errors import Conflict, Invalid, NotFound, require
from crest.services.flow import FlowService


class _Timer(BaseModel, extra="forbid", strict=True):
    seconds: int = Field(ge=1, le=7200)


class _RandomPick(BaseModel, extra="forbid", strict=True):
    candidates: int = Field(ge=1, le=500)


class _ReasonViewed(BaseModel, extra="forbid", strict=True):
    reason_id: str


# Client-sent event types: payload model (None = no payload) and whether node_id is required.
EVENT_RULES: dict[EventTypeCode, tuple[type[BaseModel] | None, bool]] = {
    EventTypeCode.NODE_VIEWED: (None, True),
    EventTypeCode.ACTION_CHOSEN: (None, True),
    EventTypeCode.RANDOM_PICK: (_RandomPick, True),
    EventTypeCode.TIMER_STARTED: (_Timer, True),
    EventTypeCode.TIMER_COMPLETED: (_Timer, True),
    EventTypeCode.REASON_VIEWED: (_ReasonViewed, False),
}


def event_out(ev: m.SessionEvent) -> EventOut:
    return EventOut(
        id=ev.id,
        session_id=ev.session_id,
        ts=ev.ts,
        type=ev.event_type.code,
        node_id=ev.node_id,
        payload=ev.payload,
    )


class SessionService:
    def __init__(self, session: Session, now: Callable[[], datetime] = m.utcnow):
        self.s, self.now = session, now
        self.repo, self.flow_repo = TrackingRepo(session), FlowRepo(session)
        self.flow = FlowService(session, now)

    # ---- helpers -----------------------------------------------------------------------------

    def _get(self, session_id: str) -> m.UrgeSession:
        sess = self.repo.get_session(session_id)
        if sess is None:
            raise NotFound(f"session {session_id!r} not found")
        return sess

    def _open(self, session_id: str) -> m.UrgeSession:
        sess = self._get(session_id)
        if sess.outcome is not None:
            raise Conflict(f"session {session_id!r} is already closed ({sess.outcome})")
        return sess

    def _node(self, node_id: str | None, field: str, version_id: int | None = None) -> None:
        if node_id is not None and not self.flow.in_version(node_id, version_id):
            raise Invalid(f"{field}: {node_id!r} is not in this flow")

    def _trigger(self, node_id: str, version_id: int) -> None:
        if node_id not in self.flow.top_level_ids(version_id):
            raise Invalid(f"trigger_node_id: {node_id!r} is not a trigger")

    def _close(self, sess: m.UrgeSession, outcome: SessionOutcome, now: datetime) -> None:
        # max(): a wall clock stepped backwards must not break CHECK(ended_at >= started_at).
        sess.outcome, sess.ended_at = outcome, max(now, sess.started_at)

    def _rated(self, sess: m.UrgeSession, phase: str, value: int, now: datetime) -> None:
        self.repo.add_event(
            sess.id, EventTypeCode.INTENSITY_RATED, now, payload={"phase": phase, "value": value}
        )

    # ---- lifecycle ---------------------------------------------------------------------------

    def _new(self, data: SessionStart, now: datetime) -> m.UrgeSession:
        """Create a session without committing (callers own the unit of work)."""
        if data.entry is SessionEntry.OK_CHECKIN and data.intensity_start is not None:
            raise Invalid("a check-in has no intensity")
        if not data.is_test:
            # A real session left open was never closed out: mark it abandoned.
            for old in self.repo.open_sessions():
                self._close(old, SessionOutcome.ABANDONED, now)
        sess = m.UrgeSession(
            started_at=now,
            entry=data.entry,
            intensity_start=data.intensity_start,
            flow_version_id=require(self.flow_repo.current_version_id(), "flow"),
            is_test=data.is_test,
        )
        if data.entry is SessionEntry.OK_CHECKIN:
            self._close(sess, SessionOutcome.OK, now)
        self.repo.add(sess)
        self.repo.flush()
        if data.intensity_start is not None:
            self._rated(sess, "start", data.intensity_start, now)
        return sess

    def start(self, data: SessionStart) -> SessionOut:
        sess = self._new(data, self.now())
        self.s.commit()
        return SessionOut.model_validate(sess)

    def get(self, session_id: str) -> SessionOut:
        return SessionOut.model_validate(self._get(session_id))

    def open(self) -> OpenSessionOut:
        found = self.repo.open_sessions()
        if not found:
            return OpenSessionOut(session=None, check_back_due=False)
        sess = found[0]
        due_at = sess.started_at + timedelta(
            minutes=require(self.flow_repo.profile(), "profile").check_back_minutes
        )
        return OpenSessionOut(
            session=SessionOut.model_validate(sess), check_back_due=self.now() >= due_at
        )

    def update(self, session_id: str, data: SessionUpdate) -> SessionOut:
        now = self.now()
        sess = self._open(session_id)
        if sess.entry is not SessionEntry.CRAVING:
            raise Invalid("only craving sessions can be updated")
        if data.trigger_node_id is not None:
            self._trigger(data.trigger_node_id, sess.flow_version_id)
            sess.trigger_node_id = data.trigger_node_id
        if data.intensity_end is not None:
            sess.intensity_end = data.intensity_end
            self._rated(sess, "end", data.intensity_end, now)
        if data.outcome is not None:
            self._close(sess, data.outcome, now)
        self.s.commit()
        return SessionOut.model_validate(sess)

    # ---- inside a session --------------------------------------------------------------------

    def add_event(self, session_id: str, data: EventIn) -> EventOut:
        sess = self._open(session_id)
        model, needs_node = EVENT_RULES[data.type]
        if needs_node and data.node_id is None:
            raise Invalid(f"{data.type} needs node_id")
        self._node(data.node_id, "node_id")
        payload: dict[str, Any] | None = None
        if model is None:
            if data.payload:
                raise Invalid(f"{data.type} takes no payload")
        else:
            try:
                payload = model.model_validate(data.payload or {}).model_dump()
            except ValidationError as e:
                raise Invalid(f"payload: {e.errors()[0]['msg']}") from e
            if data.type is EventTypeCode.REASON_VIEWED:
                reason = self.flow_repo.reason(payload["reason_id"])
                if reason is None or reason.archived_at is not None:
                    raise Invalid(f"unknown reason {payload['reason_id']!r}")
        ev = self.repo.add_event(sess.id, data.type, self.now(), data.node_id, payload)
        self.s.commit()
        return event_out(ev)

    def halt(self, session_id: str, data: HaltIn) -> int:
        now = self.now()
        sess = self._open(session_id)
        row = m.HaltCheck(session_id=sess.id, ts=now, **data.model_dump())
        self.repo.add(row)
        self.repo.flush()
        self.repo.add_event(sess.id, EventTypeCode.HALT_RECORDED, now, payload={"halt_id": row.id})
        self.s.commit()
        return row.id

    def note(self, session_id: str, data: NoteIn) -> int:
        now = self.now()
        sess = self._open(session_id)
        self._node(data.node_id, "node_id")
        row = m.JournalEntry(session_id=sess.id, node_id=data.node_id, ts=now, body=data.body)
        self.repo.add(row)
        self.repo.flush()
        self.repo.add_event(
            sess.id, EventTypeCode.NOTE_ADDED, now, data.node_id, payload={"journal_id": row.id}
        )
        self.s.commit()
        return row.id

    def slip(self, session_id: str | None, data: SlipIn) -> SessionOut:
        """Log a slip on an open craving session, or (no id) on a new one: always reachable.

        Everything is checked before anything is written, and it all commits together.
        """
        now = self.now()
        if session_id is None:
            # Riding a wave already? The slip belongs to that session, not a new one.
            open_cravings = [
                s for s in self.repo.open_sessions() if s.entry is SessionEntry.CRAVING
            ]
            sess = open_cravings[0] if open_cravings else None
        else:
            sess = self._open(session_id)
            if sess.entry is not SessionEntry.CRAVING:
                raise Invalid("a slip belongs to a craving session")
        version_id = (
            sess.flow_version_id if sess else require(self.flow_repo.current_version_id(), "flow")
        )
        if data.trigger_node_id is not None:
            self._trigger(data.trigger_node_id, version_id)
        self._node(data.skipped_step_node_id, "skipped_step_node_id", version_id)

        if sess is None:
            sess = self._new(SessionStart(entry=SessionEntry.CRAVING), now)
        if data.trigger_node_id is not None and sess.trigger_node_id is None:
            sess.trigger_node_id = data.trigger_node_id
        self.repo.add(m.Slip(session_id=sess.id, ts=now, **data.model_dump()))
        self.repo.add_event(sess.id, EventTypeCode.SLIP_LOGGED, now, data.trigger_node_id)
        self._close(sess, SessionOutcome.SLIPPED, now)
        self.s.commit()
        return SessionOut.model_validate(sess)
