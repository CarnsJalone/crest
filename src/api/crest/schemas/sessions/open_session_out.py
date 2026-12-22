from pydantic import BaseModel

from crest.schemas.sessions.session_out import SessionOut


class OpenSessionOut(BaseModel):
    session: SessionOut | None
    check_back_due: bool  # open long enough that the app should ask about it first
