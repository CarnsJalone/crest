from datetime import datetime

from crest.schemas.config import Orm


class EventOut(Orm):
    id: int
    session_id: str
    ts: datetime
    type: str
    swell_id: str | None
    break_id: str | None
    principle_id: str | None
    payload: dict[str, object] | None
