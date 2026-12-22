from datetime import datetime

from pydantic import BaseModel

from crest.models.enums.check_back_reason import CheckBackReason


class CheckBackOut(BaseModel):
    id: str
    session_id: str
    reason: CheckBackReason
    break_id: str | None
    due_at: datetime
    snoozes: int
    can_snooze: bool
    url: str  # where answering it happens, inside the app
