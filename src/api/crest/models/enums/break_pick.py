"""BreakPick: how a break came to be started."""

from enum import StrEnum


class BreakPick(StrEnum):
    """How a break came to be started."""

    CHOSEN = "chosen"  # the person picked it (or "I can't decide" did, on the pick page)
    CAPSIZE = "capsize"  # "I'm about to capsize" picked it at random and started it
    PLANNED = "planned"  # asked for ahead of time, started from the planned check-in

    @property
    def asks_after(self) -> bool:
        """Started before anything was asked: the swell and ratings come afterwards."""
        return self is not BreakPick.CHOSEN
