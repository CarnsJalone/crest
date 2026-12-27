"""One person's next-time notes."""

from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from crest.models.next_time_note import NextTimeNote
from crest.models.swell import Swell


class NoteRepo:
    def __init__(self, session: Session, user_id: str):
        self.s, self.user_id = session, user_id

    def _mine(self) -> Select[NextTimeNote, str]:
        """Each note with its swell's name (archived swells included), newest first."""
        return (
            select(NextTimeNote, Swell.name)
            .outerjoin(Swell, Swell.id == NextTimeNote.swell_id)
            .where(NextTimeNote.user_id == self.user_id)
            .order_by(NextTimeNote.created_at.desc(), NextTimeNote.id.desc())
        )

    def _rows(self, q: Select[NextTimeNote, str]) -> list[tuple[NextTimeNote, str | None]]:
        return [(note, name) for note, name in self.s.execute(q)]

    def all(self) -> list[tuple[NextTimeNote, str | None]]:
        return self._rows(self._mine())

    def shown_for_swell(self, swell_id: str, limit: int) -> list[tuple[NextTimeNote, str | None]]:
        q = self._mine().where(NextTimeNote.swell_id == swell_id, NextTimeNote.hidden.is_(False))
        return self._rows(q.limit(limit))

    def get(self, note_id: str) -> NextTimeNote | None:
        row = self.s.get(NextTimeNote, note_id)
        return row if row is not None and row.user_id == self.user_id else None

    def for_session(self, session_id: str) -> NextTimeNote | None:
        return self.s.scalar(
            select(NextTimeNote).where(
                NextTimeNote.session_id == session_id, NextTimeNote.user_id == self.user_id
            )
        )

    def swell_name(self, swell_id: str | None) -> str | None:
        swell = self.s.get(Swell, swell_id) if swell_id else None
        return swell.name if swell else None
