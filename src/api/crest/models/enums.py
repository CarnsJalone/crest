"""Closed vocabularies shared by the DB, the API and the config files. One definition each (DRY)."""

from enum import StrEnum


class PrincipleScope(StrEnum):
    BREAK = "break"  # shown with the breaks that list it
    GLOBAL = "global"  # shown everywhere, behind "Remember why"


class SessionEntry(StrEnum):
    OK_CHECKIN = "ok_checkin"  # "I'm OK right now"
    CRAVING = "craving"  # "Riding a wave"


class SessionOutcome(StrEnum):
    OK = "ok"  # check-ins close immediately with this
    RODE_IT_OUT = "rode_it_out"
    SLIPPED = "slipped"
    ABANDONED = "abandoned"  # never closed; set when the next session starts


class EventTypeCode(StrEnum):
    """Rows of the `event_type` lookup table; synced into the DB at startup (source of truth)."""

    SWELL_CHOSEN = "swell_chosen"
    BREAK_VIEWED = "break_viewed"
    RANDOM_PICK = "random_pick"
    PRINCIPLE_VIEWED = "principle_viewed"
    INTENSITY_RATED = "intensity_rated"
    SLIP_LOGGED = "slip_logged"


class ConfigSource(StrEnum):
    FILE = "file"
    EDITOR_EXPORT = "editor-export"
