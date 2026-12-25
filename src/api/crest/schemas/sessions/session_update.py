from typing import Literal

from pydantic import BaseModel

from crest.models.enums.session_outcome import SessionOutcome
from crest.schemas.types import Intensity, Slug


class SessionUpdate(BaseModel):
    swell_id: Slug | None = None
    intensity_start: Intensity | None = None
    intensity_before: Intensity | None = None  # the rating before the latest break
    intensity_end: Intensity | None = None
    # A slip goes through POST .../slip so it always gets its Slip row and slip_logged event.
    outcome: Literal[SessionOutcome.RODE_IT_OUT] | None = None
