"""Interval rules ("at least N days between marks on counter X") and counter marks."""

from collections.abc import Callable
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import EventTypeCode
from crest.repositories.flow import FlowRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.flow import RuleStatus
from crest.schemas.sessions import CounterMarkOut
from crest.services.errors import Conflict, Invalid, NotFound, require


class RuleService:
    def __init__(self, session: Session, now: Callable[[], datetime] = m.utcnow):
        self.s, self.now = session, now
        self.flow, self.tracking = FlowRepo(session), TrackingRepo(session)

    def status(self, rule_id: str) -> RuleStatus:
        rule = self.flow.rule(rule_id)
        if rule is None or rule.archived_at is not None:
            raise NotFound(f"rule {rule_id!r} not found")
        return self.status_of(rule)

    def status_of(self, rule: m.Rule) -> RuleStatus:
        tz = ZoneInfo(require(self.flow.profile(), "profile").timezone)
        last = self.tracking.last_mark(rule.counter)
        days_since = next_on = None
        allowed = True
        if last is not None:
            last_day = last.ts.astimezone(tz).date()
            days_since = (self.now().astimezone(tz).date() - last_day).days
            next_on = last_day + timedelta(days=rule.min_interval_days)
            allowed = days_since >= rule.min_interval_days
        return RuleStatus(
            rule_id=rule.id,
            label=rule.label,
            counter=rule.counter,
            min_interval_days=rule.min_interval_days,
            last_mark_at=last.ts if last else None,
            days_since=days_since,
            allowed=allowed,
            next_allowed_on=next_on,
        )

    def statuses(self) -> list[RuleStatus]:
        return [self.status_of(r) for r in self.flow.rules()]

    def mark(
        self, counter: str, session_id: str | None = None, ts: datetime | None = None
    ) -> CounterMarkOut:
        now = self.now()
        if ts is not None:
            if ts.tzinfo is None:
                raise Invalid("ts must include a timezone offset")
            if ts > now:
                raise Invalid("ts is in the future")
        if session_id is not None:
            sess = self.tracking.get_session(session_id)
            if sess is None:
                raise NotFound(f"session {session_id!r} not found")
            if sess.is_test:  # preview sessions must never move a real gate
                raise Invalid("test sessions cannot mark counters")
            if sess.outcome is not None:
                raise Conflict(f"session {session_id!r} is already closed")
        mark = m.CounterMark(counter=counter, ts=ts or now, session_id=session_id)
        self.tracking.add(mark)
        if session_id is not None:
            self.tracking.add_event(
                session_id, EventTypeCode.COUNTER_MARKED, now, payload={"counter": counter}
            )
        self.s.commit()
        return CounterMarkOut.model_validate(mark)
