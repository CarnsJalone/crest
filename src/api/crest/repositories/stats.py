"""Read-only queries behind Insights. Test (editor preview) sessions are always excluded."""

from datetime import datetime

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from api.crest import models as m
from api.crest.models.enums import EventTypeCode, SessionEntry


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

    def page(
        self,
        *,
        entry: SessionEntry | None,
        start: datetime | None,
        end: datetime | None,
        after: tuple[datetime, str] | None,
        limit: int,
    ) -> list[m.UrgeSession]:
        """Newest first. `start` inclusive, `end` exclusive; `after` is the (started_at, id) of
        the last row already seen, so rows sharing a timestamp are never skipped."""
        q = select(m.UrgeSession).where(m.UrgeSession.is_test.is_(False))
        if entry is not None:
            q = q.where(m.UrgeSession.entry == entry)
        if start is not None:
            q = q.where(m.UrgeSession.started_at >= start)
        if end is not None:
            q = q.where(m.UrgeSession.started_at < end)
        if after is not None:
            ts, sid = after
            q = q.where(
                or_(
                    m.UrgeSession.started_at < ts,
                    and_(m.UrgeSession.started_at == ts, m.UrgeSession.id < sid),
                )
            )
        q = q.order_by(m.UrgeSession.started_at.desc(), m.UrgeSession.id.desc()).limit(limit)
        return list(self.s.scalars(q))

    def first_started_at(self) -> datetime | None:
        return self.s.scalar(
            select(m.UrgeSession.started_at)
            .where(m.UrgeSession.is_test.is_(False))
            .order_by(m.UrgeSession.started_at)
            .limit(1)
        )

    def break_names_for(self, session_ids: list[str]) -> dict[str, list[tuple[str, str]]]:
        """(break_id, name) viewed per session, in first-view order, once each."""
        rows = self.s.execute(
            select(m.SessionEvent.session_id, m.SessionEvent.break_id, m.Break.name)
            .join(m.EventType, m.EventType.id == m.SessionEvent.event_type_id)
            .join(m.Break, m.Break.id == m.SessionEvent.break_id)
            .where(
                m.EventType.code == EventTypeCode.BREAK_VIEWED.value,
                m.SessionEvent.session_id.in_(session_ids),
            )
            .order_by(m.SessionEvent.id)
        )
        out: dict[str, list[tuple[str, str]]] = {}
        for sid, bid, name in rows:
            seen = out.setdefault(sid, [])
            if bid is not None and all(bid != b for b, _ in seen):
                seen.append((bid, name))
        return out
