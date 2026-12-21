"""Sessions: check-ins, craving sessions and everything recorded inside them.

Each write method is one unit of work and commits. Free text (the slip note) is never logged.
"""

from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from crest import models as m
from crest.breaks import REGISTRY, BreakContext
from crest.models.enums import BreakResult, EventTypeCode, SessionEntry, SessionOutcome
from crest.repositories.config import ConfigRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.sessions import (
    EVENT_RULES,
    BreakFinishIn,
    BreakStartOut,
    EventIn,
    EventOut,
    OpenSessionOut,
    SessionOut,
    SessionStart,
    SessionUpdate,
    SlipIn,
)
from crest.services.config import ConfigService
from crest.services.errors import Invalid, NotFound, SessionClosed, require


def event_out(ev: m.SessionEvent) -> EventOut:
    return EventOut(
        id=ev.id,
        session_id=ev.session_id,
        ts=ev.ts,
        type=ev.event_type.code,
        swell_id=ev.swell_id,
        break_id=ev.break_id,
        principle_id=ev.principle_id,
        payload=ev.payload,
    )


class SessionService:
    def __init__(self, session: Session, now: Callable[[], datetime] = m.utcnow):
        self.s, self.now = session, now
        self.repo, self.config_repo = TrackingRepo(session), ConfigRepo(session)
        self.config = ConfigService(session, now)

    # ---- helpers -----------------------------------------------------------------------------

    def _get(self, session_id: str) -> m.UrgeSession:
        sess = self.repo.get_session(session_id)
        if sess is None:
            raise NotFound(f"session {session_id!r} not found")
        return sess

    def _open(self, session_id: str) -> m.UrgeSession:
        sess = self._get(session_id)
        if sess.outcome is not None:
            raise SessionClosed(f"session {session_id!r} is already closed ({sess.outcome})")
        return sess

    def _swell(self, swell_id: str, version_id: int) -> None:
        if not self.config.has_swell(swell_id, version_id):
            raise Invalid(f"swell_id: {swell_id!r} is not a swell")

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
            config_version_id=require(self.config_repo.current_version_id(), "config"),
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
            minutes=require(self.config_repo.profile(), "profile").check_back_minutes
        )
        return OpenSessionOut(
            session=SessionOut.model_validate(sess), check_back_due=self.now() >= due_at
        )

    def update(self, session_id: str, data: SessionUpdate) -> SessionOut:
        now = self.now()
        sess = self._open(session_id)
        if sess.entry is not SessionEntry.CRAVING:
            raise Invalid("only craving sessions can be updated")
        if data.swell_id is not None:
            self._swell(data.swell_id, sess.config_version_id)
            if data.swell_id != sess.swell_id:
                sess.swell_id = data.swell_id
                self.repo.add_event(
                    sess.id, EventTypeCode.SWELL_CHOSEN, now, swell_id=data.swell_id
                )
        rated = data.intensity_start is not None or data.intensity_end is not None
        if rated and sess.swell_id is not None and not self.config.swell_intensity(sess.swell_id):
            raise Invalid("this swell does not use an intensity rating")
        if data.intensity_start is not None:
            sess.intensity_start = data.intensity_start
            self._rated(sess, "start", data.intensity_start, now)
        if data.intensity_end is not None:
            sess.intensity_end = data.intensity_end
            self._rated(sess, "end", data.intensity_end, now)
        if data.outcome is not None:
            self._close(sess, data.outcome, now)
        self.s.commit()
        return SessionOut.model_validate(sess)

    # ---- inside a session --------------------------------------------------------------------

    def add_event(self, session_id: str, data: EventIn) -> EventOut | None:
        """Record a client event. `data.once` skips it if it repeats the session's latest event
        (a page reload or back/forward must not double-count); returns None in that case."""
        sess = self._open(session_id)
        model, needs = EVENT_RULES[data.type]
        refs = {"break_id": data.break_id, "principle_id": data.principle_id}
        for name, value in refs.items():
            if (name == needs) != (value is not None):
                raise Invalid(f"{data.type} {'needs' if name == needs else 'takes no'} {name}")
        if data.break_id is not None:
            if sess.swell_id is None:
                raise Invalid("choose a swell first")
            if not self.config.offers_break(sess.swell_id, data.break_id, sess.config_version_id):
                raise Invalid(f"break_id: {data.break_id!r} is not offered by this swell")
        if data.principle_id is not None:
            principle = self.config_repo.principle(data.principle_id)
            if principle is None or principle.archived_at is not None:
                raise Invalid(f"unknown principle {data.principle_id!r}")
        payload: dict[str, Any] | None = None
        if model is None:
            if data.payload:
                raise Invalid(f"{data.type} takes no payload")
        else:
            try:
                payload = model.model_validate(data.payload or {}).model_dump()
            except ValidationError as e:
                raise Invalid(f"payload: {e.errors()[0]['msg']}") from e
        last = self.repo.last_event(sess.id) if data.once else None
        if last is not None and (last.event_type.code, last.break_id, last.principle_id) == (
            data.type.value,
            data.break_id,
            data.principle_id,
        ):
            return None
        ev = self.repo.add_event(
            sess.id,
            data.type,
            self.now(),
            swell_id=sess.swell_id if data.break_id else None,
            break_id=data.break_id,
            principle_id=data.principle_id,
            payload=payload,
        )
        self.s.commit()
        return event_out(ev)

    def _break_of_swell(self, sess: m.UrgeSession, break_id: str) -> m.Break:
        if sess.swell_id is None:
            raise Invalid("choose a swell first")
        if not self.config.offers_break(sess.swell_id, break_id, sess.config_version_id):
            raise Invalid(f"break_id: {break_id!r} is not offered by this swell")
        return require(self.config_repo.break_(break_id), f"break {break_id!r}")

    def start_break(self, session_id: str, break_id: str) -> BreakStartOut:
        """Begin a break: its type decides what that means (a timed break reports when it ends)."""
        sess = self._open(session_id)
        brk = self._break_of_swell(sess, break_id)
        now = self.now()
        strategy = REGISTRY[brk.type]
        started = strategy.start(BreakContext(session=sess, brk=brk, now=now))
        self.repo.add_event(
            sess.id,
            EventTypeCode.BREAK_STARTED,
            now,
            swell_id=sess.swell_id,
            break_id=brk.id,
            payload={"ends_at": started.ends_at.isoformat()} if started.ends_at else None,
        )
        self.s.commit()
        return BreakStartOut(
            break_id=brk.id, type=brk.type, started_at=now, ends_at=started.ends_at
        )

    def finish_break(self, session_id: str, break_id: str, data: BreakFinishIn) -> None:
        """Record how a break ended: done, skipped or stopped."""
        sess = self._open(session_id)
        self._break_of_swell(sess, break_id)
        self.repo.add_event(
            sess.id,
            EventTypeCode.BREAK_FINISHED,
            self.now(),
            swell_id=sess.swell_id,
            break_id=break_id,
            payload={"result": BreakResult(data.result).value},
        )
        self.s.commit()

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
            sess.config_version_id
            if sess
            else require(self.config_repo.current_version_id(), "config")
        )
        if data.swell_id is not None:
            self._swell(data.swell_id, version_id)

        if sess is None:
            sess = self._new(SessionStart(entry=SessionEntry.CRAVING), now)
        if data.swell_id is not None and sess.swell_id is None:
            sess.swell_id = data.swell_id
        self.repo.add(m.Slip(session_id=sess.id, ts=now, **data.model_dump()))
        self.repo.add_event(sess.id, EventTypeCode.SLIP_LOGGED, now, swell_id=data.swell_id)
        self._close(sess, SessionOutcome.SLIPPED, now)
        self.s.commit()
        return SessionOut.model_validate(sess)
