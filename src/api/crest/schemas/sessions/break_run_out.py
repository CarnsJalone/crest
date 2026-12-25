from datetime import datetime

from pydantic import BaseModel

from crest.models.enums.break_pick import BreakPick
from crest.models.enums.break_result import BreakResult
from crest.models.enums.game_id import GameId


class BreakRunOut(BaseModel):
    """A break that was started on a wave. While it is unfinished it locks the wave."""

    id: str
    break_id: str
    # The swell the wave had when this break started; null until the person names it.
    swell_id: str | None
    pick: BreakPick
    position: int  # 1, 2, 3, ...: the order the wave's breaks were started in
    started_at: datetime
    ends_at: datetime
    extended_minutes: int
    finished_at: datetime | None = None
    result: BreakResult | None = None
    intensity_before: int | None = None  # how strong the wave was before this break
    intensity_after: int | None = None  # the re-rating after this break
    # "Try a different one" works: a running capsize break, with another break to swap to.
    can_swap: bool = False
    # The pending break-timer check-back, so the page can mark it seen; null once finished.
    check_back_id: str | None
    game: GameId | None = None  # the game this run plays; only for game breaks
    # Earlier runs of this game the person started: the game opens on its first board when 0.
    game_plays: int = 0
