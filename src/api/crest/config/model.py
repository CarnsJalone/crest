"""The config contract: `crest.yaml` plus one YAML file per swell, break and principle.

`schema/*.schema.json` are GENERATED from these models (`crest schema --write schema`).

Structural rules live here (types, lengths, slug format, unknown keys rejected). Cross-file rules
(unique ids, references resolve, ...) live in crest.config.validator.
"""

from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from crest.models.enums.break_type import BreakType
from crest.models.enums.game_id import GameId

Slug = Annotated[
    str,
    Field(
        pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$",
        max_length=64,
        description="Stable id (lowercase-kebab). It is the analytics key: renaming = a new item.",
    ),
]
Name = Annotated[str, Field(min_length=1, max_length=200)]
Description = Annotated[str, Field(max_length=1000)]
Icon = Annotated[str, Field(pattern=r"^[a-z0-9-]+$", max_length=64, description="Lucide icon id")]


class _Strict(BaseModel):
    # Unknown keys are errors: a typo like "brakes" must fail loudly, not vanish.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Profile(_Strict):
    """Deprecated: each account has its own name and timezone. What is written here only fills in
    the defaults for an account made without them."""

    name: Annotated[str, Field(min_length=1, max_length=64)]
    timezone: str = Field(default="UTC", description="IANA zone used to bucket days")

    @field_validator("timezone")
    @classmethod
    def _known_zone(cls, v: str) -> str:
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError) as e:
            raise ValueError(f"unknown IANA timezone {v!r}") from e
        return v


class CrestFile(_Strict):
    """`crest.yaml`: the settings every account shares."""

    profile: Profile | None = Field(
        default=None,
        json_schema_extra={"deprecated": True},
        description="Deprecated: name and timezone now belong to each account (the Account page). "
        "If present, they only set the defaults for new accounts.",
    )
    greetings: Annotated[
        list[Annotated[str, Field(min_length=1, max_length=200)]], Field(min_length=1)
    ]
    check_back_minutes: Annotated[int, Field(ge=1, le=240)] = 15
    break_minutes: Annotated[int, Field(ge=1, le=60)] = Field(
        default=3, description="Default timer for a break that does not set its own `minutes`"
    )


class Ref(_Strict):
    """A reference to another item by id. A mapping (not a bare string) leaves room for options."""

    id: Slug


class Swell(_Strict):
    """What is making the wave rise."""

    id: Slug
    name: Name
    description: Description | None = None
    icon: Icon | None = None
    intensity: bool = Field(default=True, description="Ask for a 1-10 rating at start and end")
    breaks: list[Ref] = Field(
        default_factory=list,
        description="Breaks that help with this swell. A break can also join by naming this "
        "swell in its `swells`.",
    )


class Step(_Strict):
    text: Annotated[str, Field(min_length=1, max_length=300)]
    seconds: Annotated[int, Field(ge=1, le=600)] | None = Field(
        default=None, description="Optional timer for this step"
    )


ButtonLabel = Annotated[str, Field(min_length=1, max_length=40)]


class Break(_Strict):
    """Something solid for a rising wave to break on: one thing that helps.

    `type` decides how it is done: `guided-instructions` (the default; optional `steps`),
    `background-task` (go do it away from the screen), `game` (a short game; `games` narrows
    which) or `trusted-contact` (text someone; offered per person, not through swells). Every break
    is started, timed (`minutes`) and ended with a Done button; the labels are configurable.
    """

    id: Slug
    name: Name
    description: Description | None = None
    icon: Icon | None = None
    type: BreakType = BreakType.GUIDED_INSTRUCTIONS
    minutes: Annotated[int, Field(ge=1, le=60)] | None = Field(
        default=None, description="This break's timer; defaults to `break_minutes` in crest.yaml"
    )
    start_label: ButtonLabel | None = Field(
        default=None, description="Text of the start button (default: the type's own)"
    )
    done_label: ButtonLabel | None = Field(
        default=None,
        description='Text of the done button, e.g. "I\'m back" or "I sent the text"',
    )
    steps: Annotated[list[Step], Field(max_length=20)] = Field(
        default_factory=list, description="Only for guided-instructions"
    )
    games: Annotated[list[GameId], Field(max_length=20)] = Field(
        default_factory=list,
        description="Only for game breaks: the games to pick from at random; empty means every "
        "game. List one to always play it.",
    )
    principles: list[Ref] = Field(default_factory=list)
    swells: list[Ref] = Field(
        default_factory=list,
        description="Swells this break helps with; joins it to them without editing the swell",
    )

    @model_validator(mode="after")
    def _fits_type(self) -> "Break":
        if self.games and self.type is not BreakType.GAME:
            raise ValueError(f"games only apply to {BreakType.GAME.value} breaks")
        if len(set(self.games)) != len(self.games):
            raise ValueError("games must not repeat")
        if self.steps and self.type is not BreakType.GUIDED_INSTRUCTIONS:
            raise ValueError(f"steps only apply to {BreakType.GUIDED_INSTRUCTIONS.value} breaks")
        return self


class Principle(_Strict):
    """A foundational idea to keep in mind during the journey."""

    id: Slug
    name: Name
    description: Description | None = None
    scope: Literal["break", "global"] = Field(
        default="break",
        description="`global` shows everywhere; `break` shows with the breaks that list it",
    )
    breaks: list[Ref] = Field(
        default_factory=list,
        description="Breaks this principle shows with; only for scope 'break'",
    )

    @model_validator(mode="after")
    def _breaks_need_break_scope(self) -> "Principle":
        if self.breaks and self.scope == "global":
            raise ValueError("a global principle already shows everywhere, so it needs no breaks")
        return self


KINDS: dict[str, type[BaseModel]] = {
    "crest": CrestFile,
    "swell": Swell,
    "break": Break,
    "principle": Principle,
}


def json_schema(kind: str) -> dict[str, Any]:
    schema = KINDS[kind].model_json_schema(by_alias=True, mode="validation")
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema}
