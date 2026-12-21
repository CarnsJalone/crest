"""A break type's server side: one strategy per `BreakType`, found in `crest.breaks.REGISTRY`."""

from dataclasses import dataclass
from datetime import datetime
from typing import ClassVar, Protocol

from crest import models as m
from crest.models.enums import BreakType


@dataclass(frozen=True)
class BreakContext:
    session: m.UrgeSession
    brk: m.Break
    now: datetime


@dataclass(frozen=True)
class BreakStart:
    """What starting a break produces: when it ends, if it is timed."""

    ends_at: datetime | None = None


class BreakStrategy(Protocol):
    type: ClassVar[BreakType]
    available: ClassVar[bool]

    def start(self, ctx: BreakContext) -> BreakStart: ...
