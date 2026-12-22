from pydantic import BaseModel

from crest.models.enums.session_entry import SessionEntry
from crest.schemas.types import Intensity


class SessionStart(BaseModel):
    entry: SessionEntry
    intensity_start: Intensity | None = None
    is_test: bool = False
