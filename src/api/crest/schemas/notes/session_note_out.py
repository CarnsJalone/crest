from pydantic import BaseModel

from crest.schemas.notes.note_out import NoteOut


class SessionNoteOut(BaseModel):
    note: NoteOut | None
