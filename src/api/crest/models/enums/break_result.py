"""BreakResult: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class BreakResult(StrEnum):
    DONE = "done"
    SKIPPED = "skipped"
    STOPPED = "stopped"
