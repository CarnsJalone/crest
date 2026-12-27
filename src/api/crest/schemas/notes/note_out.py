from datetime import datetime

from pydantic import BaseModel

from crest.models.enums.note_source import NoteSource


class NoteOut(BaseModel):
    id: str
    swell_id: str | None
    swell_name: str | None  # kept when the swell is archived
    text: str
    source: NoteSource
    hidden: bool
    created_at: datetime
