from pydantic import BaseModel

from crest.schemas.types import Intensity


class StillRidingIn(BaseModel):
    """ "I'm still riding": how strong the wave is now, after the latest break, if it was rated."""

    intensity: Intensity | None = None
