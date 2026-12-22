from datetime import datetime

from crest.models.enums.session_entry import SessionEntry
from crest.models.enums.session_outcome import SessionOutcome
from crest.schemas.config import Orm
from crest.schemas.sessions.break_run_out import BreakRunOut


class SessionOut(Orm):
    id: str
    started_at: datetime
    ended_at: datetime | None
    entry: SessionEntry
    intensity_start: int | None
    intensity_end: int | None
    outcome: SessionOutcome | None
    swell_id: str | None
    config_version_id: int
    is_test: bool
    continued_from_id: str | None = None  # "I'm still riding": the wave this one carries on from
    active_break: BreakRunOut | None = None  # set while a break is running (it locks the wave)
