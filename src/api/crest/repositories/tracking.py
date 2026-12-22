"""Write/read access to what happened: sessions, events, detail rows, counter marks."""

from datetime import datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.models.check_back import CheckBack
from crest.models.enums.check_back_reason import CheckBackReason
from crest.models.enums.check_back_status import CheckBackStatus
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.event_type import EventType
from crest.models.session_event import SessionEvent
from crest.models.slip import Slip
from crest.models.urge_session import UrgeSession


class TrackingRepo:
    def __init__(self, session: Session):
        self.s = session
        self._type_ids: dict[str, int] = {}

    def add(self, obj: object) -> None:
        self.s.add(obj)

    def flush(self) -> None:
        self.s.flush()

    def get_session(self, session_id: str) -> UrgeSession | None:
        return self.s.get(UrgeSession, session_id)

    def open_sessions(self, *, include_test: bool = False) -> list[UrgeSession]:
        q = select(UrgeSession).where(UrgeSession.outcome.is_(None))
        if not include_test:
            q = q.where(UrgeSession.is_test.is_(False))
        return list(self.s.scalars(q.order_by(UrgeSession.started_at.desc())))

    def _type_id(self, code: EventTypeCode) -> int:
        if not self._type_ids:
            self._type_ids = {t.code: t.id for t in self.s.scalars(select(EventType))}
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
    ) -> SessionEvent:
        ev = SessionEvent(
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

    def last_event(self, session_id: str) -> SessionEvent | None:
        return self.s.scalar(
            select(SessionEvent)
            .where(SessionEvent.session_id == session_id)
            .order_by(SessionEvent.id.desc())
            .limit(1)
        )

    def slip(self, session_id: str) -> Slip | None:
        return self.s.get(Slip, session_id)

    # ---- check-backs ---------------------------------------------------------------------------

    def get_check_back(self, check_back_id: str) -> CheckBack | None:
        return self.s.get(CheckBack, check_back_id)

    def pending_check_backs(
        self, *, session_id: str | None = None, reason: CheckBackReason | None = None
    ) -> list[CheckBack]:
        """Pending ones on open, real sessions, soonest first."""
        q = (
            select(CheckBack)
            .join(UrgeSession, UrgeSession.id == CheckBack.session_id)
            .where(
                CheckBack.status == CheckBackStatus.PENDING,
                UrgeSession.outcome.is_(None),
                UrgeSession.is_test.is_(False),
            )
            .order_by(CheckBack.due_at, CheckBack.created_at)
        )
        if session_id is not None:
            q = q.where(CheckBack.session_id == session_id)
        if reason is not None:
            q = q.where(CheckBack.reason == reason)
        return list(self.s.scalars(q))

    def open_check_backs(self, session_id: str) -> list[CheckBack]:
        """Every unresolved one on a session (pending or already dispatched)."""
        return list(
            self.s.scalars(
                select(CheckBack).where(
                    CheckBack.session_id == session_id,
                    CheckBack.status.in_([CheckBackStatus.PENDING, CheckBackStatus.DISPATCHED]),
                )
            )
        )
