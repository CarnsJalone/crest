"""Check-backs ("how did it go?"): making, answering and listing them.

The server owns the clock; the app, browser notifications and notification services all read the
same rows. A break-timer check-back is the running break's timer, so snoozing one is the same as
extending the break (one source of truth, `BreakService.extend`).
"""

from collections.abc import Callable
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.check_back import CheckBack
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.urge_session import UrgeSession
from crest.repositories.tracking import TrackingRepo
from crest.schemas.sessions.check_back_out import CheckBackOut
from crest.schemas.sessions.snooze_in import MAX_SNOOZES, SnoozeIn
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.session_access import open_session

Extend = Callable[[str, int], object]  # (session_id, minutes): moves the running break's end


def check_back_path(cb: CheckBack) -> str:
    """Where answering it happens, inside the app: a timer goes to its break (where Done is)."""
    if cb.reason is CheckBackReason.BREAK_TIMER and cb.break_id:
        return f"/s/{cb.session_id}/b/{cb.break_id}"
    return f"/s/{cb.session_id}/close"


def check_back_out(cb: CheckBack) -> CheckBackOut:
    is_timer = cb.reason is CheckBackReason.BREAK_TIMER
    return CheckBackOut(
        id=cb.id,
        session_id=cb.session_id,
        reason=cb.reason,
        break_id=cb.break_id,
        due_at=cb.due_at,
        snoozes=cb.snoozes,
        can_snooze=is_timer or cb.snoozes < MAX_SNOOZES,
        url=check_back_path(cb),
    )


class CheckBackService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        *,
        user_id: str | None,
        extend: Extend | None = None,
    ):
        self.s, self.now, self.extend = session, now, extend
        self.repo = TrackingRepo(session, user_id)

    # ---- making and ending them (no commit: the caller owns the unit of work) -----------------

    def ask_later(
        self,
        sess: UrgeSession,
        reason: CheckBackReason,
        due_at: datetime,
        now: datetime,
        *,
        break_id: str | None = None,
        break_run_id: str | None = None,
        snoozes: int = 0,
    ) -> CheckBack:
        cb = CheckBack(
            session_id=sess.id,
            reason=reason,
            break_id=break_id,
            break_run_id=break_run_id,
            due_at=due_at,
            created_at=now,
            status=CheckBackStatus.PENDING,
            snoozes=snoozes,
        )
        self.repo.add(cb)
        return cb

    def end(self, cbs: list[CheckBack], status: CheckBackStatus, now: datetime) -> None:
        for cb in cbs:
            cb.status, cb.resolved_at = status, now

    # ---- the API ------------------------------------------------------------------------------

    def pending(self) -> list[CheckBackOut]:
        """What is waiting to be asked about, soonest first (due or not yet)."""
        return [check_back_out(cb) for cb in self.repo.pending_check_backs()]

    def _get(self, check_back_id: str) -> CheckBack:
        cb = self.repo.get_check_back(check_back_id)
        if cb is None:
            raise NotFound(f"check-back {check_back_id!r} not found")
        return cb

    def seen(self, check_back_id: str) -> CheckBackOut:
        """The app showed it, so there is no need to send it anywhere else. Safe to repeat."""
        cb = self._get(check_back_id)
        if cb.seen_at is None:
            cb.seen_at = self.now()
            self.s.commit()
        return check_back_out(cb)

    def snooze(self, check_back_id: str, data: SnoozeIn) -> CheckBackOut:
        """Ask again later. A wave check-back is replaced (at most three times a wave); a break
        timer moves the break's end, exactly like extending it."""
        now = self.now()
        cb = self._get(check_back_id)
        if cb.status is not CheckBackStatus.PENDING:
            raise Conflict("this check-back was already answered")
        if cb.reason is CheckBackReason.BREAK_TIMER and cb.break_run_id is not None:
            if self.extend is None:
                raise Invalid("break timers cannot be snoozed here")
            self.extend(cb.session_id, data.minutes)
            self.s.refresh(cb)
            fresh = self.repo.pending_check_backs(
                session_id=cb.session_id, reason=CheckBackReason.BREAK_TIMER
            )
            return check_back_out(fresh[-1])
        if cb.snoozes >= MAX_SNOOZES:
            raise Invalid("that is the last snooze for this wave")
        sess = open_session(self.repo, cb.session_id)
        self.end([cb], CheckBackStatus.RESOLVED, now)
        fresh_cb = self.ask_later(
            sess,
            cb.reason,
            now + timedelta(minutes=data.minutes),
            now,
            break_id=cb.break_id,
            snoozes=cb.snoozes + 1,
        )
        self.s.commit()
        return check_back_out(fresh_cb)
