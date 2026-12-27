from pydantic import BaseModel

from crest.schemas.notes.note_out import NoteOut


class NotesOut(BaseModel):
    notes: list[NoteOut]  # newest first
