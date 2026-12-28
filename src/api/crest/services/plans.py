"""Planned check-ins: "ask me how the water is at 9 PM".

One per account. A plan exists before any wave does, so it is not a check-back. The server owns
the clock; the app and the worker read the same row. Plans add nothing to events, logs, stats or
history beyond the `break_started` of a break started from one.
"""

import random
import threading
from collections.abc import Callable
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.user import User
from crest.models.wave_plan import WavePlan
from crest.repositories.config import ConfigRepo
from crest.repositories.plans import PlanRepo
from crest.schemas.plans.plan_break import PlanBreak
from crest.schemas.plans.plan_in import PlanIn
from crest.schemas.plans.plan_out import PlanOut
from crest.schemas.plans.when import When
from crest.schemas.sessions.session_out import SessionOut
from crest.services.errors import Conflict, Invalid, NotFound
from crest.services.sessions import SessionService

EXPIRES = timedelta(hours=4)  # this far past due, a plan is gone

# One instance only, so a process lock is enough to keep "one pending plan" true and to stop a
# double tap starting two waves.
_WRITES = threading.Lock()


def next_due(hour: int, now: datetime, tz: ZoneInfo) -> datetime:
    """The next moment the clock in `tz` reads `hour`:00, in UTC.

    A time that happens twice (clocks going back) means the first one. A time that does not
    happen (clocks going forward) means the first valid moment after it, which is what the
    default `fold=0` reading of the skipped time gives.
    """
    today = now.astimezone(tz).date()
    for ahead in range(3):
        day = today + timedelta(days=ahead)
        due = datetime.combine(day, time(hour), tzinfo=tz).astimezone(UTC)
        if due > now:
            return due
    raise AssertionError("an hour comes round within two days")


def when(due_at: datetime, now: datetime, tz: ZoneInfo) -> When:
    today: date = now.astimezone(tz).date()
    return "tomorrow" if due_at.astimezone(tz).date() > today else "today"


def expired(plan: WavePlan, now: datetime) -> bool:
    return now - plan.due_at > EXPIRES


class PlanService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        rng: random.Random | None = None,
        *,
        user: User,
    ):
        self.s, self.now, self.user_id = session, now, user.id
        self.timezone = user.timezone
        self.repo, self.config_repo = PlanRepo(session, user.id), ConfigRepo(session)
        self.sessions = SessionService(session, now, rng, user_id=user.id)
        self.config = self.sessions.config

    def _tz(self) -> ZoneInfo:
        return ZoneInfo(self.timezone)

    def out(self, plan: WavePlan) -> PlanOut:
        brk = None
        # A break that has left the library is not named: starting the plan starts the wave only.
        if plan.break_id is not None and plan.break_id in self.config.break_pool():
            row = self.config_repo.break_(plan.break_id)
            brk = PlanBreak(id=row.id, name=row.name) if row else None
        return PlanOut(
            id=plan.id,
            break_=brk,
            hour=plan.due_at.astimezone(self._tz()).hour,
            due_at=plan.due_at,
            when=when(plan.due_at, self.now(), self._tz()),
        )

    def current(self) -> PlanOut | None:
        now = self.now()
        plan = next((p for p in self.repo.pending() if not expired(p, now)), None)
        return self.out(plan) if plan else None

    def _end(self, plan: WavePlan, status: CheckBackStatus) -> None:
        plan.status, plan.resolved_at = status, self.now()

    def _cancel_pending(self) -> None:
        for plan in self.repo.pending():
            self._end(plan, CheckBackStatus.CANCELLED)
        self.s.flush()  # one pending plan per account: end it before the next is added

    def put(self, data: PlanIn) -> PlanOut:
        if data.break_id is not None and data.break_id not in self.config.break_pool():
            raise Invalid(f"break_id: {data.break_id!r} is not a break you can start")
        now = self.now()
        with _WRITES:
            self._cancel_pending()
            plan = WavePlan(
                user_id=self.user_id,
                break_id=data.break_id,
                due_at=next_due(data.hour, now, self._tz()),
                created_at=now,
                status=CheckBackStatus.PENDING,
            )
            self.s.add(plan)
            self.s.commit()
        return self.out(plan)

    def cancel(self) -> None:
        with _WRITES:
            self._cancel_pending()
            self.s.commit()

    def _get(self, plan_id: str) -> WavePlan:
        plan = self.repo.get(plan_id)
        if plan is None:
            raise NotFound(f"plan {plan_id!r} not found")
        return plan

    def seen(self, plan_id: str) -> None:
        """The app showed it, so there is no need to send it anywhere else. Safe to repeat."""
        plan = self._get(plan_id)
        if plan.seen_at is None:
            plan.seen_at = self.now()
            self.s.commit()

    def calm(self, plan_id: str) -> None:
        """ "Waters are calm": the plan is answered and nothing else is recorded."""
        with _WRITES:
            plan = self._get(plan_id)
            if plan.status is CheckBackStatus.PENDING:
                gone = expired(plan, self.now())
                self._end(plan, CheckBackStatus.CANCELLED if gone else CheckBackStatus.RESOLVED)
                self.s.commit()

    def start(self, plan_id: str) -> SessionOut:
        """Answer the plan by riding: the open wave, else a new one, with the planned break."""
        with _WRITES:
            plan = self._get(plan_id)
            now = self.now()
            if plan.status is CheckBackStatus.PENDING and expired(plan, now):
                self._end(plan, CheckBackStatus.CANCELLED)
                self.s.commit()
            if plan.status is not CheckBackStatus.PENDING:
                raise Conflict("this plan was already answered")
            wanted = plan.break_id
            if wanted is not None and wanted not in self.config.break_pool():
                wanted = None
            sess = self.sessions.begin_planned(wanted, now)
            self._end(plan, CheckBackStatus.RESOLVED)
            self.s.commit()
        return self.sessions.get(sess.id)
