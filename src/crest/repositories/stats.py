"""Read-only queries behind Insights. Test (editor preview) sessions are always excluded."""

from sqlalchemy import select
from sqlalchemy.orm import Session

from crest import models as m
from crest.models.enums import EventTypeCode


class StatsRepo:
    def __init__(self, session: Session):
        self.s = session

    def sessions(self) -> list[m.UrgeSession]:
        return list(
            self.s.scalars(
                select(m.UrgeSession)
                .where(m.UrgeSession.is_test.is_(False))
                .order_by(m.UrgeSession.started_at)
            )
        )

    def viewed_breaks(self) -> list[tuple[str, str, m.UrgeSession]]:
        """(break_id, name, session) per break viewed, once per session and break."""
        rows = self.s.execute(
            select(m.SessionEvent.break_id, m.Break.name, m.UrgeSession)
            .join(m.EventType, m.EventType.id == m.SessionEvent.event_type_id)
            .join(m.Break, m.Break.id == m.SessionEvent.break_id)
            .join(m.UrgeSession, m.UrgeSession.id == m.SessionEvent.session_id)
            .where(
                m.EventType.code == EventTypeCode.BREAK_VIEWED.value,
                m.UrgeSession.is_test.is_(False),
            )
            .distinct()
        )
        return [(bid, name, sess) for bid, name, sess in rows if bid is not None]

    def swell_names(self, ids: set[str]) -> dict[str, str]:
        rows = self.s.execute(select(m.Swell.id, m.Swell.name).where(m.Swell.id.in_(ids)))
        return {sid: name for sid, name in rows}
