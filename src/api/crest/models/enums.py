"""Closed vocabularies shared by the DB, the API and the config files. One definition each (DRY)."""

from enum import StrEnum


class PrincipleScope(StrEnum):
    BREAK = "break"  # shown with the breaks that list it
    GLOBAL = "global"  # shown everywhere, behind "Remember why"


class BreakType(StrEnum):
    """How a break is done. Each type has one strategy on the API and one view in the app."""

    GUIDED_INSTRUCTIONS = "guided-instructions"  # read it, or follow its steps, then "Done"
    GAME = "game"  # a short visual game (not built yet)
    BACKGROUND_TASK = "background-task"  # go do it away from the screen; a timer brings you back


class BreakResult(StrEnum):
    DONE = "done"
    SKIPPED = "skipped"
    STOPPED = "stopped"


class CheckBackReason(StrEnum):
    BREAK_TIMER = "break_timer"  # a timed break ended: how did it go?
    WAVE_OPEN = "wave_open"  # a wave has sat open for the check-back time


class CheckBackStatus(StrEnum):
    PENDING = "pending"
    DISPATCHED = "dispatched"  # claimed for delivery outside the app
    RESOLVED = "resolved"  # answered, snoozed, or the wave closed
    CANCELLED = "cancelled"  # superseded (a break was started again)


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
    BREAK_STARTED = "break_started"
    BREAK_FINISHED = "break_finished"


class ConfigSource(StrEnum):
    FILE = "file"
    EDITOR_EXPORT = "editor-export"
