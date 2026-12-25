"""Read-only queries behind Insights. Test (editor preview) sessions are always excluded."""

from datetime import datetime

from sqlalchemy import ColumnElement, and_, or_, select
from sqlalchemy.orm import Session

from crest.models.break_ import Break
from crest.models.break_run import BreakRun
from crest.models.enums.break_result import BreakResult
from crest.models.enums.event_type_code import EventTypeCode
from crest.models.enums.session_entry import SessionEntry
from crest.models.event_type import EventType
from crest.models.session_event import SessionEvent
from crest.models.swell import Swell
from crest.models.urge_session import UrgeSession


def _not_swapped_away() -> ColumnElement[bool]:
    """A break only looked at counts. One that was run on the wave counts unless every run of
    it was swapped away (`skipped`): it was never tried."""
    runs = select(BreakRun.id).where(
        BreakRun.session_id == SessionEvent.session_id, BreakRun.break_id == SessionEvent.break_id
    )
    kept = runs.where(or_(BreakRun.result.is_(None), BreakRun.result != BreakResult.SKIPPED))
    return or_(~runs.exists(), kept.exists())


class StatsRepo:
    """Every query is about one user's waves; there is no way to ask about anyone else's."""

    def __init__(self, session: Session, user_id: str):
        self.s = session
        self.user_id = user_id

    def sessions(self) -> list[UrgeSession]:
        return list(
            self.s.scalars(
                select(UrgeSession)
                .where(UrgeSession.is_test.is_(False), UrgeSession.user_id == self.user_id)
                .order_by(UrgeSession.started_at)
            )
        )

    def viewed_breaks(self) -> list[tuple[str, str, UrgeSession]]:
        """(break_id, name, session) per break viewed, once per session and break."""
        rows = self.s.execute(
            select(SessionEvent.break_id, Break.name, UrgeSession)
            .join(EventType, EventType.id == SessionEvent.event_type_id)
            .join(Break, Break.id == SessionEvent.break_id)
            .join(UrgeSession, UrgeSession.id == SessionEvent.session_id)
            .where(
                EventType.code == EventTypeCode.BREAK_VIEWED.value,
                UrgeSession.is_test.is_(False),
                UrgeSession.user_id == self.user_id,
                _not_swapped_away(),
            )
            .distinct()
        )
        return [(bid, name, sess) for bid, name, sess in rows if bid is not None]

    def swell_names(self, ids: set[str]) -> dict[str, str]:
        rows = self.s.execute(select(Swell.id, Swell.name).where(Swell.id.in_(ids)))
        return {sid: name for sid, name in rows}

    def page(
        self,
        *,
        entry: SessionEntry | None,
        start: datetime | None,
        end: datetime | None,
        after: tuple[datetime, str] | None,
        limit: int,
    ) -> list[UrgeSession]:
        """Newest first. `start` inclusive, `end` exclusive; `after` is the (started_at, id) of
        the last row already seen, so rows sharing a timestamp are never skipped."""
        q = select(UrgeSession).where(
            UrgeSession.is_test.is_(False), UrgeSession.user_id == self.user_id
        )
        if entry is not None:
            q = q.where(UrgeSession.entry == entry)
        if start is not None:
            q = q.where(UrgeSession.started_at >= start)
        if end is not None:
            q = q.where(UrgeSession.started_at < end)
        if after is not None:
            ts, sid = after
            q = q.where(
                or_(
                    UrgeSession.started_at < ts,
                    and_(UrgeSession.started_at == ts, UrgeSession.id < sid),
                )
            )
        q = q.order_by(UrgeSession.started_at.desc(), UrgeSession.id.desc()).limit(limit)
        return list(self.s.scalars(q))

    def first_started_at(self) -> datetime | None:
        return self.s.scalar(
            select(UrgeSession.started_at)
            .where(UrgeSession.is_test.is_(False), UrgeSession.user_id == self.user_id)
            .order_by(UrgeSession.started_at)
            .limit(1)
        )

    def break_names_for(self, session_ids: list[str]) -> dict[str, list[tuple[str, str]]]:
        """(break_id, name) viewed per session, in first-view order, once each."""
        rows = self.s.execute(
            select(SessionEvent.session_id, SessionEvent.break_id, Break.name)
            .join(EventType, EventType.id == SessionEvent.event_type_id)
            .join(Break, Break.id == SessionEvent.break_id)
            .where(
                EventType.code == EventTypeCode.BREAK_VIEWED.value,
                SessionEvent.session_id.in_(session_ids),
                _not_swapped_away(),
            )
            .order_by(SessionEvent.id)
        )
        out: dict[str, list[tuple[str, str]]] = {}
        for sid, bid, name in rows:
            seen = out.setdefault(sid, [])
            if bid is not None and all(bid != b for b, _ in seen):
                seen.append((bid, name))
        return out
