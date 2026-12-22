from pydantic import BaseModel

from crest.schemas.types import Slug, Text


class SlipIn(BaseModel):
    swell_id: Slug | None = None
    next_time_note: Text | None = None
