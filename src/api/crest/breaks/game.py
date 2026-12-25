from typing import ClassVar

from crest.breaks.base import BreakContext, BreakStart
from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId


class Game:
    """A short visual game. Each start picks one at random from the break's pool."""

    type: ClassVar[BreakType] = BreakType.GAME
    available: ClassVar[bool] = True
    authorable: ClassVar[bool] = True
    default_start_label: ClassVar[str] = "Play"
    default_done_label: ClassVar[str] = "I'm done"

    def start(self, ctx: BreakContext) -> BreakStart:
        pool = ctx.brk.games or list(GameId)
        if len(pool) > 1 and ctx.last_game in pool:
            pool = [g for g in pool if g != ctx.last_game]
        return BreakStart(game=ctx.rng.choice(pool))
