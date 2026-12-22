from datetime import datetime

from pydantic import BaseModel


class BreakRunOut(BaseModel):
    """A break that was started. While it is unfinished it locks the wave."""

    id: str
    break_id: str
    started_at: datetime
    ends_at: datetime
    extended_minutes: int
    check_back_id: str | None  # the pending break-timer check-back, so the page can mark it seen
