from pydantic import BaseModel

from crest.schemas.support.contact_out import ContactOut


class SupportOut(BaseModel):
    reach_out_enabled: bool
    prepopulate: bool
    message: str  # the saved text, else the default
    contacts: list[ContactOut]
    max_contacts: int
