from pydantic import BaseModel

from crest.schemas.types import Slug


class SessionNoteIn(BaseModel):
    text: str | None  # blank or null deletes the note
    swell_id: Slug | None = None  # only used when the wave has no swell
