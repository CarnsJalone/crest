"""CheckBackReason: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class CheckBackReason(StrEnum):
    BREAK_TIMER = "break_timer"  # a timed break ended: how did it go?
    WAVE_OPEN = "wave_open"  # a wave has sat open for the check-back time
