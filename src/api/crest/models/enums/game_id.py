"""GameId: the closed list of games the app ships."""

from enum import StrEnum


class GameId(StrEnum):
    """Ids are permanent analytics keys: never rename one, add a new id instead.

    Every id needs a game in the app (`GAMES` in `src/client/src/app/games/registry.ts`).
    """

    CURRENT = "current"  # turn tiles so a current reaches every tile
    TIDEPOOL = "tidepool"  # slide shells; two alike become one bigger
    DRIFT = "drift"  # slide and turn falling stones to fill and lift a row
    COVE = "cove"  # fit every stone into a rock pool exactly
    UNTANGLE = "untangle"  # drag floats until no ropes cross
