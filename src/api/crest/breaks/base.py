"""A break type's server side: one strategy per `BreakType`, found in `crest.breaks.REGISTRY`."""

import random
from dataclasses import dataclass
from datetime import datetime
from typing import ClassVar, Protocol

from crest.models.break_ import Break
from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId
from crest.models.urge_session import UrgeSession


@dataclass(frozen=True)
class BreakContext:
    session: UrgeSession
    brk: Break
    now: datetime
    rng: random.Random
    last_game: GameId | None = None


@dataclass(frozen=True)
class BreakStart:
    """What starting a break produces. The service sets the timer; a type may add more."""

    game: GameId | None = None  # the game a game break picked


class BreakStrategy(Protocol):
    type: ClassVar[BreakType]
    available: ClassVar[bool]
    authorable: ClassVar[bool]  # can an admin make one in Shape or pick its type
    default_start_label: ClassVar[str]
    default_done_label: ClassVar[str]

    def start(self, ctx: BreakContext) -> BreakStart: ...
