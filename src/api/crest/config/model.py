"""The config contract: `crest.yaml` plus one YAML file per swell, break and principle.

`schema/*.schema.json` are GENERATED from these models (`crest schema --write schema`).

Structural rules live here (types, lengths, slug format, unknown keys rejected). Cross-file rules
(unique ids, references resolve, ...) live in crest.config.validator.
"""

from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, field_validator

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
    """`crest.yaml`: who the app is for and the small global settings."""

    profile: Profile
    greetings: Annotated[
        list[Annotated[str, Field(min_length=1, max_length=200)]], Field(min_length=1)
    ]
    check_back_minutes: Annotated[int, Field(ge=1, le=240)] = 15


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
    breaks: Annotated[list[Ref], Field(min_length=1)]


class Break(_Strict):
    """One thing that helps a rising wave."""

    id: Slug
    name: Name
    description: Description | None = None
    icon: Icon | None = None
    principles: list[Ref] = Field(default_factory=list)


class Principle(_Strict):
    """A foundational idea to keep in mind during the journey."""

    id: Slug
    name: Name
    description: Description | None = None
    scope: Literal["break", "global"] = Field(
        default="break",
        description="`global` shows everywhere; `break` shows with the breaks that list it",
    )


KINDS: dict[str, type[BaseModel]] = {
    "crest": CrestFile,
    "swell": Swell,
    "break": Break,
    "principle": Principle,
}


def json_schema(kind: str) -> dict[str, Any]:
    schema = KINDS[kind].model_json_schema(by_alias=True, mode="validation")
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema}
