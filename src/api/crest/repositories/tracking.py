"""Write/read access to what happened: sessions, events, detail rows, counter marks."""

from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import CheckBackReason, CheckBackStatus, EventTypeCode


class TrackingRepo:
    def __init__(self, session: Session):
        self.s = session
        self._type_ids: dict[str, int] = {}

    def add(self, obj: object) -> None:
        self.s.add(obj)

    def flush(self) -> None:
        self.s.flush()

    def get_session(self, session_id: str) -> m.UrgeSession | None:
        return self.s.get(m.UrgeSession, session_id)

    def open_sessions(self, *, include_test: bool = False) -> list[m.UrgeSession]:
        q = select(m.UrgeSession).where(m.UrgeSession.outcome.is_(None))
        if not include_test:
            q = q.where(m.UrgeSession.is_test.is_(False))
        return list(self.s.scalars(q.order_by(m.UrgeSession.started_at.desc())))

    def _type_id(self, code: EventTypeCode) -> int:
        if not self._type_ids:
            self._type_ids = {t.code: t.id for t in self.s.scalars(select(m.EventType))}
        return self._type_ids[code.value]

    def add_event(
        self,
        session_id: str,
        code: EventTypeCode,
        ts: datetime,
        *,
        swell_id: str | None = None,
        break_id: str | None = None,
        principle_id: str | None = None,
        payload: dict[str, Any] | None = None,
    ) -> m.SessionEvent:
        ev = m.SessionEvent(
            session_id=session_id,
            event_type_id=self._type_id(code),
            ts=ts,
            swell_id=swell_id,
            break_id=break_id,
            principle_id=principle_id,
            payload=payload,
        )
        self.s.add(ev)
        return ev

    def last_event(self, session_id: str) -> m.SessionEvent | None:
        return self.s.scalar(
            select(m.SessionEvent)
            .where(m.SessionEvent.session_id == session_id)
            .order_by(m.SessionEvent.id.desc())
            .limit(1)
        )

    def slip(self, session_id: str) -> m.Slip | None:
        return self.s.get(m.Slip, session_id)

    # ---- check-backs ---------------------------------------------------------------------------

    def get_check_back(self, check_back_id: str) -> m.CheckBack | None:
        return self.s.get(m.CheckBack, check_back_id)

    def pending_check_backs(
        self, *, session_id: str | None = None, reason: CheckBackReason | None = None
    ) -> list[m.CheckBack]:
        """Pending ones on open, real sessions, soonest first."""
        q = (
            select(m.CheckBack)
            .join(m.UrgeSession, m.UrgeSession.id == m.CheckBack.session_id)
            .where(
                m.CheckBack.status == CheckBackStatus.PENDING,
                m.UrgeSession.outcome.is_(None),
                m.UrgeSession.is_test.is_(False),
            )
            .order_by(m.CheckBack.due_at, m.CheckBack.created_at)
        )
        if session_id is not None:
            q = q.where(m.CheckBack.session_id == session_id)
        if reason is not None:
            q = q.where(m.CheckBack.reason == reason)
        return list(self.s.scalars(q))

    def open_check_backs(self, session_id: str) -> list[m.CheckBack]:
        """Every unresolved one on a session (pending or already dispatched)."""
        return list(
            self.s.scalars(
                select(m.CheckBack).where(
                    m.CheckBack.session_id == session_id,
                    m.CheckBack.status.in_([CheckBackStatus.PENDING, CheckBackStatus.DISPATCHED]),
                )
            )
        )
