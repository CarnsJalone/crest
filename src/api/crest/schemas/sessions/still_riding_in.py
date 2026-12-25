from pydantic import BaseModel

from crest.schemas.types import Intensity, Slug


class StillRidingIn(BaseModel):
    """ "I'm still riding": how strong the wave is now, after the latest break, if it was rated."""

    intensity: Intensity | None = None
    intensity_before: Intensity | None = None  # the rating before the latest break
    swell_id: Slug | None = None  # what stirred it, if the person says now
