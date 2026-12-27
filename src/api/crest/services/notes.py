"""Next-time notes: what someone told themselves to try, returned by swell.

Note text never goes into events, logs, notifications, exports or stats, and hiding or editing
records no event.
"""

import threading
from collections.abc import Callable
from datetime import datetime

from sqlalchemy.orm import Session

from crest.models.base import utcnow
from crest.models.enums.note_source import NoteSource
from crest.models.enums.session_outcome import SessionOutcome
from crest.models.next_time_note import NextTimeNote
from crest.models.urge_session import UrgeSession
from crest.repositories.notes import NoteRepo
from crest.repositories.tracking import TrackingRepo
from crest.schemas.notes.note_out import NoteOut
from crest.schemas.notes.note_update import NoteUpdate
from crest.schemas.notes.notes_out import NotesOut
from crest.schemas.notes.session_note_in import SessionNoteIn
from crest.schemas.notes.session_note_out import SessionNoteOut
from crest.services.config import ConfigService
from crest.services.errors import Invalid, NotFound, NotRidden
from crest.services.session_access import get_session

MAX_TEXT = 2000
SHOWN = 3

# One instance only, so a process lock is enough to stop a double tap inserting two notes for
# one wave.
_WRITES = threading.Lock()


class NoteService:
    def __init__(self, db: Session, now: Callable[[], datetime] = utcnow, *, user_id: str):
        self.s, self.now, self.user_id = db, now, user_id
        self.repo = NoteRepo(db, user_id)

    def _out(self, note: NextTimeNote, swell_name: str | None) -> NoteOut:
        return NoteOut(
            id=note.id,
            swell_id=note.swell_id,
            swell_name=swell_name,
            text=note.text,
            source=note.source,
            hidden=note.hidden,
            created_at=note.created_at,
        )

    def all(self) -> NotesOut:
        return NotesOut(notes=[self._out(n, name) for n, name in self.repo.all()])

    def for_swell(self, swell_id: str) -> NotesOut:
        """The newest few that are not hidden. An unknown swell just has none."""
        rows = self.repo.shown_for_swell(swell_id, SHOWN)
        return NotesOut(notes=[self._out(n, name) for n, name in rows])

    def _note(self, note_id: str) -> NextTimeNote:
        note = self.repo.get(note_id)
        if note is None:
            raise NotFound(f"note {note_id!r} not found")
        return note

    def change(self, note_id: str, data: NoteUpdate) -> NoteOut:
        text = None if data.text is None else data.text.strip()
        if text is not None and not 1 <= len(text) <= MAX_TEXT:
            raise Invalid(f"text: use 1 to {MAX_TEXT} characters")
        note = self._note(note_id)
        if text is not None:
            note.text = text
        if data.hidden is not None:
            note.hidden = data.hidden
        self.s.commit()
        return self._out(note, self.repo.swell_name(note.swell_id))

    def remove(self, note_id: str) -> None:
        self.s.delete(self._note(note_id))
        self.s.commit()

    def _session(self, session_id: str) -> UrgeSession:
        return get_session(TrackingRepo(self.s, self.user_id), session_id)

    def for_session(self, session_id: str) -> SessionNoteOut:
        self._session(session_id)
        note = self.repo.for_session(session_id)
        if note is None:
            return SessionNoteOut(note=None)
        return SessionNoteOut(note=self._out(note, self.repo.swell_name(note.swell_id)))

    def put_for_session(self, session_id: str, data: SessionNoteIn) -> SessionNoteOut:
        """The ridden page's save: one note per wave, so saving again edits it."""
        sess = self._session(session_id)
        if sess.outcome is not SessionOutcome.RODE_IT_OUT:
            raise NotRidden("a note is written on a wave you rode out")
        text = (data.text or "").strip()
        if len(text) > MAX_TEXT:
            raise Invalid(f"text: use at most {MAX_TEXT} characters")
        swell_id = sess.swell_id
        # Left out (not null), a wave with no swell keeps the one the note already has.
        keep_swell = swell_id is None and "swell_id" not in data.model_fields_set
        if swell_id is None and data.swell_id is not None:
            config = ConfigService(self.s, self.now, user_id=self.user_id)
            if not config.has_swell(data.swell_id, sess.config_version_id):
                raise Invalid(f"swell_id: {data.swell_id!r} is not a swell")
            swell_id = data.swell_id
        with _WRITES:
            note = self.repo.for_session(session_id)
            if not text:
                if note is not None:
                    self.s.delete(note)
                    self.s.commit()
                return SessionNoteOut(note=None)
            if note is None:
                note = self.add(session_id, text, swell_id, NoteSource.RIDDEN)
            else:
                note.text = text
                if not keep_swell:
                    note.swell_id = swell_id
            self.s.commit()
        return SessionNoteOut(note=self._out(note, self.repo.swell_name(note.swell_id)))

    def add(
        self, session_id: str, text: str, swell_id: str | None, source: NoteSource
    ) -> NextTimeNote:
        """Adds a note without committing: the caller owns the unit of work (a slip is one)."""
        note = NextTimeNote(
            user_id=self.user_id,
            session_id=session_id,
            swell_id=swell_id,
            text=text,
            source=source,
            hidden=False,
            created_at=self.now(),
        )
        self.s.add(note)
        return note
