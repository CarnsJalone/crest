from datetime import datetime

from pydantic import BaseModel

from crest.models.enums.break_result import BreakResult


class BreakRunOut(BaseModel):
    """A break that was started on a wave. While it is unfinished it locks the wave."""

    id: str
    break_id: str
    swell_id: str  # the swell the wave had when this break started
    position: int  # 1, 2, 3, ...: the order the wave's breaks were started in
    started_at: datetime
    ends_at: datetime
    extended_minutes: int
    finished_at: datetime | None = None
    result: BreakResult | None = None
    intensity_after: int | None = None  # the re-rating after this break
    # The pending break-timer check-back, so the page can mark it seen; null once finished.
    check_back_id: str | None
