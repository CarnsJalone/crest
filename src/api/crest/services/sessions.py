"""Sessions: check-ins, craving sessions and everything recorded inside them.

Each write method is one unit of work and commits. Free text (the slip note, kept by
`services.notes`) is never logged.
Breaks live in `services.breaks`, check-backs in `services.check_backs`.
"""

import random
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

from pydantic import ValidationError
from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.note_source import NoteSource
from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.session_event import SessionEvent
from crest.models.slip import Slip
from crest.models.urge_session import UrgeSession
from crest.repositories.config import ConfigRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.sessions.event_in import EventIn
from crest.schemas.sessions.event_out import EventOut
from crest.schemas.sessions.event_rules import EVENT_RULES
from crest.schemas.sessions.open_session_out import OpenSessionOut
from crest.schemas.sessions.session_out import SessionOut
from crest.schemas.sessions.session_start import SessionStart
from crest.schemas.sessions.session_update import SessionUpdate
from crest.schemas.sessions.slip_in import SlipIn
from crest.schemas.sessions.still_riding_in import StillRidingIn
from crest.services.breaks import BreakService
from crest.services.config import ConfigService
from crest.services.errors import Invalid, require
from crest.services.notes import NoteService
from crest.services.session_access import get_session, open_session


def event_out(ev: SessionEvent) -> EventOut:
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
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        rng: random.Random | None = None,
        *,
        user_id: str,
    ):
        self.s, self.now, self.user_id = session, now, user_id
        self.repo, self.config_repo = TrackingRepo(session, user_id), ConfigRepo(session)
        self.config = ConfigService(session, now, user_id=user_id)
        self.breaks = BreakService(session, now, rng, user_id=user_id)
        self.check_backs = self.breaks.check_backs
        self.notes = NoteService(session, now, user_id=user_id)

    def _out(self, sess: UrgeSession) -> SessionOut:
        out = SessionOut.model_validate(sess)
        out.active_break = self.breaks.active_out(sess.id)
        out.break_runs = self.breaks.runs_out(sess.id)
        return out

    # ---- helpers -----------------------------------------------------------------------------

    def _get(self, session_id: str) -> UrgeSession:
        return get_session(self.repo, session_id)

    def _open(self, session_id: str) -> UrgeSession:
        return open_session(self.repo, session_id)

    def _swell(self, swell_id: str, version_id: int) -> None:
        if not self.config.has_swell(swell_id, version_id):
            raise Invalid(f"swell_id: {swell_id!r} is not a swell")

    def _close(self, sess: UrgeSession, outcome: SessionOutcome, now: datetime) -> None:
        # max(): a wall clock stepped backwards must not break CHECK(ended_at >= started_at).
        sess.outcome, sess.ended_at = outcome, max(now, sess.started_at)
        for cb in self.repo.open_check_backs(sess.id):  # nothing left to ask about
            cb.status, cb.resolved_at = CheckBackStatus.RESOLVED, now

    def _takes_rating(self, sess: UrgeSession, swell_id: str | None) -> bool:
        """Whether a rating is welcome on this wave with `swell_id`. After a capsize or planned
        break it always is: it was asked before the swell was named."""
        if swell_id is None or self.config.swell_intensity(swell_id):
            return True
        run = self.breaks.runs.active_run(sess.id) or self.breaks.runs.latest_finished(sess.id)
        return run is not None and run.pick.asks_after

    def _rate_before(self, sess: UrgeSession, value: int, now: datetime) -> None:
        """The rating before the latest break. It is also the wave's first one if none was
        given, so a capsize wave can say "It went from 9 to 5"."""
        self.breaks.rate_before(sess, value)
        if sess.intensity_start is None:
            sess.intensity_start = value
            self._rated(sess, "start", value, now)
        else:
            self._rated(sess, "before", value, now)

    def _rated(self, sess: UrgeSession, phase: str, value: int, now: datetime) -> None:
        self.repo.add_event(
            sess.id, EventTypeCode.INTENSITY_RATED, now, payload={"phase": phase, "value": value}
        )

    # ---- lifecycle ---------------------------------------------------------------------------

    def _new(self, data: SessionStart, now: datetime) -> UrgeSession:
        """Create a session without committing (callers own the unit of work)."""
        if data.entry is SessionEntry.OK_CHECKIN and data.intensity_start is not None:
            raise Invalid("a check-in has no intensity")
        if not data.is_test:
            # A real session left open was never closed out: mark it abandoned.
            for old in self.repo.open_sessions():
                self._close(old, SessionOutcome.ABANDONED, now)
        sess = UrgeSession(
            started_at=now,
            entry=data.entry,
            intensity_start=data.intensity_start,
            config_version_id=require(self.config_repo.current_version_id(), "config"),
            is_test=data.is_test,
            user_id=self.user_id,
        )
        if data.entry is SessionEntry.OK_CHECKIN:
            self._close(sess, SessionOutcome.OK, now)
        self.repo.add(sess)
        self.repo.flush()
        if data.intensity_start is not None:
            self._rated(sess, "start", data.intensity_start, now)
        if data.entry is SessionEntry.CRAVING and not data.is_test:
            # If this wave is still open after the check-back time, someone should ask about it.
            minutes = require(self.config_repo.profile(), "profile").check_back_minutes
            self.check_backs.ask_later(
                sess, CheckBackReason.WAVE_OPEN, now + timedelta(minutes=minutes), now
            )
        return sess

    def start(self, data: SessionStart) -> SessionOut:
        sess = self._new(data, self.now())
        self.s.commit()
        return self._out(sess)

    def _open_craving(self) -> UrgeSession | None:
        cravings = (s for s in self.repo.open_sessions() if s.entry is SessionEntry.CRAVING)
        return next(cravings, None)

    def capsize(self, session_id: str | None) -> SessionOut:
        """ "I'm about to capsize": a random break starts at once, on the given wave, else the
        open one, else a new one (one commit). Tapping again while that break runs changes
        nothing."""
        now = self.now()
        if session_id is None:
            sess = self._open_craving() or self._new(SessionStart(entry=SessionEntry.CRAVING), now)
        else:
            sess = self._open(session_id)
            if sess.entry is not SessionEntry.CRAVING:
                raise Invalid("only a craving can capsize")
        active = self.breaks.runs.active_run(sess.id)
        if active is not None:
            if active.pick is BreakPick.CAPSIZE:
                return self._out(sess)
            self.breaks.close_run(sess, BreakResult.STOPPED, now)
            self.repo.flush()
        self.breaks.begin_random(sess, now)
        self.s.commit()
        return self._out(sess)

    def begin_planned(self, break_id: str | None, now: datetime) -> UrgeSession:
        """A planned check-in answered with "start": the open wave, else a new one, and the
        planned break unless one is already running (no commit: the plan owns the unit of
        work)."""
        sess = self._open_craving() or self._new(SessionStart(entry=SessionEntry.CRAVING), now)
        if break_id is not None and self.breaks.runs.active_run(sess.id) is None:
            self.breaks.begin_planned(sess, break_id, now)
        return sess

    def get(self, session_id: str) -> SessionOut:
        return self._out(self._get(session_id))

    def open(self) -> OpenSessionOut:
        found = self.repo.open_sessions()
        if not found:
            return OpenSessionOut(session=None, check_back_due=False)
        sess = found[0]
        now = self.now()
        due = any(cb.due_at <= now for cb in self.repo.pending_check_backs(session_id=sess.id))
        return OpenSessionOut(session=self._out(sess), check_back_due=due)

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
            self.breaks.fill_swell(sess, data.swell_id)
        ratings = (data.intensity_start, data.intensity_before, data.intensity_end)
        if any(r is not None for r in ratings) and not self._takes_rating(sess, sess.swell_id):
            raise Invalid("this swell does not use an intensity rating")
        if data.intensity_start is not None:
            sess.intensity_start = data.intensity_start
            self._rated(sess, "start", data.intensity_start, now)
        if data.intensity_end is not None:
            sess.intensity_end = data.intensity_end
            self._rated(sess, "end", data.intensity_end, now)
        if data.outcome is not None:
            self.breaks.close_run(sess, BreakResult.DONE, now)
            self._close(sess, data.outcome, now)
        # after close_run, so a break still running gets its ratings
        if data.intensity_before is not None:
            self._rate_before(sess, data.intensity_before, now)
        if data.intensity_end is not None:
            self.breaks.rate_latest(sess, data.intensity_end)
        self.s.commit()
        return self._out(sess)

    def still_riding(self, session_id: str, data: StillRidingIn) -> SessionOut:
        """ "I'm still riding": the wave stays open and the person picks another break.

        The rating describes the wave now, after the break that just finished (one commit).
        """
        now = self.now()
        sess = self._open(session_id)
        if sess.entry is not SessionEntry.CRAVING:
            raise Invalid("only a craving can be ridden on")
        # Everything is checked before anything is written.
        if data.swell_id is not None:
            self._swell(data.swell_id, sess.config_version_id)
        swell_id = data.swell_id or sess.swell_id
        rated = data.intensity is not None or data.intensity_before is not None
        if rated and not self._takes_rating(sess, swell_id):
            raise Invalid("this swell does not use an intensity rating")
        if (
            data.intensity_before is not None
            and self.breaks.runs.active_run(sess.id) is None
            and self.breaks.runs.latest_finished(sess.id) is None
        ):
            raise Invalid("there is no finished break to rate")
        if data.swell_id is not None:
            if data.swell_id != sess.swell_id:
                sess.swell_id = data.swell_id
                self.repo.add_event(
                    sess.id, EventTypeCode.SWELL_CHOSEN, now, swell_id=data.swell_id
                )
            self.breaks.fill_swell(sess, data.swell_id)
        if self.breaks.close_run(sess, BreakResult.DONE, now):  # finished in another tab
            self.breaks.after_finish(sess, now)
        if data.intensity_before is not None:
            self._rate_before(sess, data.intensity_before, now)
        if data.intensity is not None:
            self.breaks.rate_latest(sess, data.intensity)
            self._rated(sess, "still_riding", data.intensity, now)
        self.s.commit()
        return self._out(sess)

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
        # A break that ran on this wave is always fine: a capsize break needs no swell.
        if data.break_id is not None and not self.breaks.has_run(sess.id, data.break_id):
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

    def slip(self, session_id: str | None, data: SlipIn) -> SessionOut:
        """Log a slip on an open craving session, or (no id) on a new one: always reachable.

        Everything is checked before anything is written, and it all commits together.
        """
        now = self.now()
        if session_id is None:
            # A wave open already? The slip belongs to that session, not a new one.
            sess = self._open_craving()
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
        if sess.swell_id is not None:
            self.breaks.fill_swell(sess, sess.swell_id)
        self.repo.add(Slip(session_id=sess.id, ts=now, swell_id=data.swell_id))
        note = (data.next_time_note or "").strip()
        if note:
            swell_id = data.swell_id or sess.swell_id
            self.notes.add(sess.id, note, swell_id, NoteSource.SLIP)
        self.repo.add_event(sess.id, EventTypeCode.SLIP_LOGGED, now, swell_id=data.swell_id)
        self.breaks.close_run(sess, BreakResult.STOPPED, now)
        self._close(sess, SessionOutcome.SLIPPED, now)
        self.s.commit()
        return self._out(sess)
