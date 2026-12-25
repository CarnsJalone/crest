from pydantic import BaseModel, ConfigDict

from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId
from crest.models.enums.principle_scope import PrincipleScope


class Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ProfileOut(Orm):
    """The settings every account shares. (A person's name and timezone are on `/auth/me`.)"""

    check_back_minutes: int
    break_minutes: int


class GreetingOut(BaseModel):
    text: str


class PrincipleOut(Orm):
    id: str
    name: str
    description: str | None = None
    scope: PrincipleScope


class SwellOut(BaseModel):
    id: str
    name: str
    description: str | None = None
    icon: str | None = None
    intensity: bool  # ask for a 1-10 rating at start and end


class StepOut(BaseModel):
    text: str
    seconds: int | None = None


class BreakOut(BaseModel):
    id: str
    name: str
    description: str | None = None
    icon: str | None = None
    type: BreakType
    steps: list[StepOut]  # guided-instructions; empty when the break has none
    games: list[GameId]  # game breaks: the pool to pick from; empty = any game
    minutes: int  # the timer: this break's own, else the global default (always set)
    start_label: str  # always set: the break's own, else its type's default
    done_label: str  # always set: the break's own, else its type's default
    summary: str | None = None  # a per-person line for the pick list (contact breaks)


class SwellsOut(BaseModel):
    config_version_id: int
    swells: list[SwellOut]


class SwellDetail(BaseModel):
    swell: SwellOut
    breaks: list[BreakOut]


class BreakDetail(BaseModel):
    chosen: BreakOut
    principles: list[PrincipleOut]  # the ones this break lists, in order


class RandomPick(BaseModel):
    chosen: BreakOut
    candidates: int


class IssueOut(BaseModel):
    where: str
    message: str


class ValidationOut(BaseModel):
    valid: bool
    errors: list[IssueOut]
    warnings: list[IssueOut]
