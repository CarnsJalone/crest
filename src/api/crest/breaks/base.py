"""A break type's server side: one strategy per `BreakType`, found in `crest.breaks.REGISTRY`."""

from dataclasses import dataclass
from datetime import datetime
from typing import ClassVar, Protocol

from crest.models.break_ import Break
from crest.models.enums.break_type import BreakType
from crest.models.urge_session import UrgeSession


@dataclass(frozen=True)
class BreakContext:
    session: UrgeSession
    brk: Break
    now: datetime


@dataclass(frozen=True)
class BreakStart:
    """What starting a break produces. The service sets the timer; a type may add more later."""


class BreakStrategy(Protocol):
    type: ClassVar[BreakType]
    available: ClassVar[bool]
    default_start_label: ClassVar[str]
    default_done_label: ClassVar[str]

    def start(self, ctx: BreakContext) -> BreakStart: ...
