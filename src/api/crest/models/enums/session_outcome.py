"""SessionOutcome: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class SessionOutcome(StrEnum):
    OK = "ok"  # check-ins close immediately with this
    RODE_IT_OUT = "rode_it_out"
    SLIPPED = "slipped"
    ABANDONED = "abandoned"  # never closed; set when the next session starts
