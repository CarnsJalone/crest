from pydantic import BaseModel

from crest.schemas.types import Intensity


class ContinueIn(BaseModel):
    """ "I'm still riding": how strong the wave is now, if it was rated."""

    intensity_end: Intensity | None = None
