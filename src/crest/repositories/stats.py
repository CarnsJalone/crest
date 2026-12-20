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

    def chosen_actions(self) -> list[tuple[str, str, m.UrgeSession]]:
        """(node_id, title, session) per action_chosen event, once per session and node."""
        rows = self.s.execute(
            select(m.SessionEvent.node_id, m.Node.title, m.UrgeSession)
            .join(m.EventType, m.EventType.id == m.SessionEvent.event_type_id)
            .join(m.Node, m.Node.id == m.SessionEvent.node_id)
            .join(m.UrgeSession, m.UrgeSession.id == m.SessionEvent.session_id)
            .where(
                m.EventType.code == EventTypeCode.ACTION_CHOSEN.value,
                m.UrgeSession.is_test.is_(False),
            )
            .distinct()
        )
        return [(nid, title, sess) for nid, title, sess in rows if nid is not None]

    def halt_checks(self) -> list[m.HaltCheck]:
        return list(
            self.s.scalars(
                select(m.HaltCheck)
                .join(m.UrgeSession, m.UrgeSession.id == m.HaltCheck.session_id)
                .where(m.UrgeSession.is_test.is_(False))
            )
        )

    def node_titles(self, ids: set[str]) -> dict[str, str]:
        return dict(self.s.execute(select(m.Node.id, m.Node.title).where(m.Node.id.in_(ids))).all())  # type: ignore[arg-type]
