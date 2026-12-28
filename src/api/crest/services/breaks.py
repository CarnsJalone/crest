"""The break lifecycle: start (locks the wave), extend, swap, finish.

A break is a `BreakRun`. While one is unfinished the wave is locked to it. The run's timer is the
wave's one pending check-back (reason `break_timer`); finishing it hands back to a normal wave
check-back so a wave left on the re-rate page still gets asked about. A break is started by
choosing it, at random by "I'm about to capsize", or from a planned check-in (`BreakPick`). The last
two may be before the wave has a swell, so their questions come afterwards (`asks_after`). Every
write method is one commit, except `close_run`, `begin_random` and `begin_planned`, which the
session and plan services call inside their own unit of work.
"""

import random
from collections.abc import Callable
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from crest.breaks import REGISTRY, BreakContext
from crest.models.base import utcnow
from crest.models.break_ import Break
from crest.models.break_run import BreakRun
from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.game_id import GameId
from crest.models.urge_session import UrgeSession
from crest.repositories.break_run import BreakRunRepo
from crest.repositories.config import ConfigRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.sessions.break_finish_in import BreakFinishIn
from crest.schemas.sessions.break_run_out import BreakRunOut
from crest.services.check_backs import CheckBackService
from crest.services.config import ConfigService
from crest.services.errors import BreakActive, Invalid, NoActiveBreak, require
from crest.services.session_access import open_session

MAX_RUN_MINUTES = 120  # a run can last at most this long from its start


class BreakService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        rng: random.Random | None = None,
        *,
        user_id: str | None,
    ):
        self.s, self.now = session, now
        self.rng = rng or random.Random()
        self.repo, self.runs = TrackingRepo(session, user_id), BreakRunRepo(session, user_id)
        self.config_repo = ConfigRepo(session)
        self.config = ConfigService(session, now, self.rng, user_id=user_id)
        self.check_backs = CheckBackService(session, now, user_id=user_id, extend=self.extend)

    # ---- reading ------------------------------------------------------------------------------

    def run_out(self, run: BreakRun) -> BreakRunOut:
        timers = self.runs.timer_check_backs(run.id, pending_only=True)
        return BreakRunOut(
            id=run.id,
            break_id=run.break_id,
            swell_id=run.swell_id,
            pick=run.pick,
            position=run.position,
            started_at=run.started_at,
            ends_at=run.ends_at,
            extended_minutes=run.extended_minutes,
            finished_at=run.finished_at,
            result=run.result,
            intensity_before=run.intensity_before,
            intensity_after=run.intensity_after,
            can_swap=self._can_swap(run),
            check_back_id=timers[-1].id if timers else None,
            game=GameId(run.game) if run.game in {g.value for g in GameId} else None,
            game_plays=self.runs.game_plays(run),
        )

    def runs_out(self, session_id: str) -> list[BreakRunOut]:
        return [self.run_out(r) for r in self.runs.runs(session_id)]

    def active_out(self, session_id: str) -> BreakRunOut | None:
        run = self.runs.active_run(session_id)
        return self.run_out(run) if run else None

    def has_run(self, session_id: str, break_id: str) -> bool:
        return any(r.break_id == break_id for r in self.runs.runs(session_id))

    # ---- helpers ------------------------------------------------------------------------------

    def _can_swap(self, run: BreakRun) -> bool:
        if run.finished_at is not None or run.pick is not BreakPick.CAPSIZE:
            return False
        return any(b != run.break_id for b in self.config.break_pool())

    def _last_rating(self, sess: UrgeSession) -> int | None:
        """The last number the person gave on this wave."""
        for run in reversed(self.runs.runs(sess.id)):
            if run.finished_at is not None and run.intensity_after is not None:
                return run.intensity_after
        return sess.intensity_start

    def _break_of_swell(self, sess: UrgeSession, break_id: str) -> Break:
        if sess.swell_id is None:
            raise Invalid("choose a swell first")
        if not self.config.offers_break(sess.swell_id, break_id, sess.config_version_id):
            raise Invalid(f"break_id: {break_id!r} is not offered by this swell")
        return require(self.config_repo.break_(break_id), f"break {break_id!r}")

    def _active(self, sess: UrgeSession) -> BreakRun:
        run = self.runs.active_run(sess.id)
        if run is None:
            raise NoActiveBreak("no break is running on this wave")
        return run

    def _new_timer(self, sess: UrgeSession, run: BreakRun, now: datetime) -> None:
        self.check_backs.ask_later(
            sess,
            CheckBackReason.BREAK_TIMER,
            run.ends_at,
            now,
            break_id=run.break_id,
            break_run_id=run.id,
        )

    # ---- writes -------------------------------------------------------------------------------

    def _begin(self, sess: UrgeSession, brk: Break, now: datetime, *, pick: BreakPick) -> BreakRun:
        """Lock the wave into `brk` and start its timer (no commit)."""
        last = self.runs.last_game()
        started = REGISTRY[brk.type].start(
            BreakContext(
                session=sess,
                brk=brk,
                now=now,
                rng=self.rng,
                last_game=GameId(last) if last in {g.value for g in GameId} else None,
            )
        )
        minutes = brk.minutes or self.config.break_minutes()
        run = BreakRun(
            session_id=sess.id,
            break_id=brk.id,
            position=self.runs.next_position(sess.id),
            swell_id=sess.swell_id,
            pick=pick,
            # A capsize or planned break asks afterwards.
            intensity_before=None if pick.asks_after else self._last_rating(sess),
            started_at=now,
            ends_at=now + timedelta(minutes=minutes),
            extended_minutes=0,
            game=started.game.value if started.game else None,
        )
        self.runs.add_run(run)
        self.s.flush()
        # The break's timer is now the question: nothing else on this wave should ask.
        self.check_backs.end(self.repo.open_check_backs(sess.id), CheckBackStatus.CANCELLED, now)
        self.repo.add_event(
            sess.id,
            EventTypeCode.BREAK_STARTED,
            now,
            swell_id=sess.swell_id,
            break_id=brk.id,
            payload={
                "ends_at": run.ends_at.isoformat(),
                "position": run.position,
                **({"game": run.game} if run.game else {}),
                **({"pick": pick.value} if pick.asks_after else {}),
            },
        )
        self._new_timer(sess, run, now)
        self.s.flush()
        return run

    def start(self, session_id: str, break_id: str) -> BreakRunOut:
        """Start a break the person chose (one commit)."""
        sess = open_session(self.repo, session_id)
        brk = self._break_of_swell(sess, break_id)
        active = self.runs.active_run(sess.id)
        if active is not None:
            raise BreakActive("a break is already running on this wave", active.break_id)
        run = self._begin(sess, brk, self.now(), pick=BreakPick.CHOSEN)
        self.s.commit()
        return self.run_out(run)

    def begin_random(self, sess: UrgeSession, now: datetime) -> BreakRun:
        """Start a break picked at random from the whole library (no commit). The caller has
        made sure none is running."""
        ran = [r.break_id for r in self.runs.runs(sess.id)]
        break_id = self.config.random_break_id(avoid=ran)
        brk = require(self.config_repo.break_(break_id), f"break {break_id!r}")
        return self._begin(sess, brk, now, pick=BreakPick.CAPSIZE)

    def begin_planned(self, sess: UrgeSession, break_id: str, now: datetime) -> BreakRun:
        """Start the break a person asked to have ready (no commit). The caller has made sure
        they can start it and none is running."""
        brk = require(self.config_repo.break_(break_id), f"break {break_id!r}")
        return self._begin(sess, brk, now, pick=BreakPick.PLANNED)

    def swap(self, session_id: str) -> BreakRunOut:
        """ "Try a different one": drop the random break and start another (one commit)."""
        sess = open_session(self.repo, session_id)
        run = self._active(sess)
        if run.pick is not BreakPick.CAPSIZE:
            raise Invalid("a break you chose cannot be swapped")
        if not self._can_swap(run):
            raise Invalid("there is no other break to swap to")
        now = self.now()
        self.close_run(sess, BreakResult.SKIPPED, now)
        self.s.flush()  # one unfinished run per wave: end this one before the next is added
        fresh = self.begin_random(sess, now)
        self.s.commit()
        return self.run_out(fresh)

    def extend(self, session_id: str, minutes: int) -> BreakRunOut:
        """Add minutes to the running break: from its end, or from now if it is already over."""
        sess = open_session(self.repo, session_id)
        run = self._active(sess)
        now = self.now()
        new_end = max(run.ends_at, now) + timedelta(minutes=minutes)
        if new_end > run.started_at + timedelta(minutes=MAX_RUN_MINUTES):
            raise Invalid(f"a break can last at most {MAX_RUN_MINUTES} minutes")
        run.ends_at = new_end
        run.extended_minutes += minutes
        self.check_backs.end(self.runs.timer_check_backs(run.id), CheckBackStatus.RESOLVED, now)
        self._new_timer(sess, run, now)
        self.repo.add_event(
            sess.id,
            EventTypeCode.BREAK_EXTENDED,
            now,
            swell_id=sess.swell_id,
            break_id=run.break_id,
            payload={"minutes": minutes},
        )
        self.s.flush()
        self.s.commit()
        return self.run_out(run)

    def close_run(self, sess: UrgeSession, result: BreakResult, now: datetime) -> bool:
        """Finish the running break, if any, without committing or scheduling anything else."""
        run = self.runs.active_run(sess.id)
        if run is None:
            return False
        run.finished_at, run.result = max(now, run.started_at), result
        self.check_backs.end(self.runs.timer_check_backs(run.id), CheckBackStatus.RESOLVED, now)
        self.repo.add_event(
            sess.id,
            EventTypeCode.BREAK_FINISHED,
            now,
            swell_id=sess.swell_id,
            break_id=run.break_id,
            payload={"result": result.value},
        )
        return True

    def after_finish(self, sess: UrgeSession, now: datetime) -> None:
        """Make sure a wave whose break just ended still gets asked about (no commit)."""
        if sess.is_test:
            return
        minutes = require(self.config_repo.profile(), "profile").check_back_minutes
        self.check_backs.ask_later(
            sess, CheckBackReason.WAVE_OPEN, now + timedelta(minutes=minutes), now
        )

    def rate_latest(self, sess: UrgeSession, value: int) -> None:
        """Put the re-rating on the break that just finished, if there is one (no commit)."""
        run = self.runs.latest_finished(sess.id)
        if run is not None:
            run.intensity_after = value

    def rate_before(self, sess: UrgeSession, value: int) -> None:
        """Put the "before" rating on the break that just finished (no commit)."""
        run = self.runs.latest_finished(sess.id)
        if run is None:
            raise Invalid("there is no finished break to rate")
        run.intensity_before = value

    def fill_swell(self, sess: UrgeSession, swell_id: str) -> None:
        """Give the wave's swell to its breaks that started before it was known (no commit).
        Events are left alone: they are a log."""
        for run in self.runs.runs(sess.id):
            if run.swell_id is None:
                run.swell_id = swell_id

    def finish(self, session_id: str, data: BreakFinishIn) -> None:
        """Done: free the wave and make sure it still gets asked about (one commit)."""
        sess = open_session(self.repo, session_id)
        self._active(sess)
        now = self.now()
        self.close_run(sess, BreakResult(data.result), now)
        self.after_finish(sess, now)
        self.s.commit()
