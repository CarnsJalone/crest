"""EventTypeCode: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class EventTypeCode(StrEnum):
    """Rows of the `event_type` lookup table; synced into the DB at startup (source of truth)."""

    SWELL_CHOSEN = "swell_chosen"
    BREAK_VIEWED = "break_viewed"
    RANDOM_PICK = "random_pick"
    PRINCIPLE_VIEWED = "principle_viewed"
    INTENSITY_RATED = "intensity_rated"
    SLIP_LOGGED = "slip_logged"
    BREAK_STARTED = "break_started"
    BREAK_FINISHED = "break_finished"
    BREAK_EXTENDED = "break_extended"
