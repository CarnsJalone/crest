"""The flow.json contract.

`schema/flow.schema.json` is GENERATED from these models (`crest schema --write`).

Structural rules live here (types, enums, lengths, slug format, unknown keys rejected).
Cross-reference rules JSON Schema can't express (unique ids, refs resolve, no cycles, depth) live
in crest.flow.validator.
"""

from typing import Annotated, Any, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import (
    BaseModel,
    ConfigDict,
    Discriminator,
    Field,
    Tag,
    field_validator,
)

from crest.models.enums import Prompt

Slug = Annotated[
    str,
    Field(
        pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$",
        max_length=64,
        description="Stable id (lowercase-kebab). Analytics key: rename = new node.",
    ),
]
Title = Annotated[str, Field(min_length=1, max_length=200)]
Detail = Annotated[str, Field(max_length=2000)]
Icon = Annotated[str, Field(pattern=r"^[a-z0-9-]+$", max_length=64, description="Lucide icon name")]


class _Strict(BaseModel):
    # Unknown keys are errors: a typo like "childern" must fail loudly, not vanish.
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


class FlowSettings(_Strict):
    default_timer_minutes: Annotated[int, Field(ge=1, le=120)] = 15
    check_back_minutes: Annotated[int, Field(ge=1, le=240)] = 15


class Rule(_Strict):
    id: Slug
    label: Annotated[str, Field(min_length=1, max_length=120)]
    counter: Slug = Field(description="Counter whose marks this rule reads")
    min_interval_days: Annotated[int, Field(ge=1, le=365)]


class Gate(_Strict):
    rule: Slug


class Ref(_Strict):
    """Reuse another node (a shared action, or any action/group) in this place."""

    ref: Slug


class Action(_Strict):
    id: Slug
    kind: Literal["action"]
    title: Title
    detail: Detail | None = None
    icon: Icon | None = None
    timer_seconds: Annotated[int, Field(ge=5, le=7200)] | None = None
    prompts: list[Prompt] = Field(default_factory=list)

    @field_validator("prompts")
    @classmethod
    def _unique_prompts(cls, v: list[Prompt]) -> list[Prompt]:
        if len(set(v)) != len(v):
            raise ValueError("prompts must not repeat")
        return v


def _child_tag(v: Any) -> str | None:
    if isinstance(v, dict):
        if "ref" in v:
            return "ref"
        return v.get("kind")  # type: ignore[no-any-return]
    if isinstance(v, Ref):
        return "ref"
    return getattr(v, "kind", None)


class Group(_Strict):
    id: Slug
    kind: Literal["group"]
    title: Title
    detail: Detail | None = None
    icon: Icon | None = None
    gate: Gate | None = None
    children: Annotated[list["Child"], Field(min_length=1)]


Child = Annotated[
    Annotated[Action, Tag("action")] | Annotated[Group, Tag("group")] | Annotated[Ref, Tag("ref")],
    Discriminator(_child_tag),
]


class Trigger(_Strict):
    """A top-level choice on the craving screen."""

    id: Slug
    kind: Literal["trigger"]
    title: Title
    detail: Detail | None = None
    icon: Icon | None = None
    gate: Gate | None = None
    children: Annotated[list[Child], Field(min_length=1)]


class Reason(_Strict):
    id: Slug
    text: Annotated[str, Field(min_length=1, max_length=500)]


Greeting = Annotated[
    str,
    Field(min_length=1, max_length=200, description="May contain {name}; nothing else in braces"),
]


class FlowFile(_Strict):
    schema_: str | None = Field(default=None, alias="$schema")
    version: Literal[1] = 1
    profile: Profile
    greetings: Annotated[list[Greeting], Field(min_length=1)]
    settings: FlowSettings = Field(default_factory=FlowSettings)
    rules: list[Rule] = Field(default_factory=list)
    nodes: Annotated[list[Trigger], Field(min_length=1)]
    shared_actions: list[Action] = Field(default_factory=list)
    reasons: list[Reason] = Field(default_factory=list)

    model_config = ConfigDict(
        extra="forbid",
        populate_by_name=True,
        title="crest flow",
        json_schema_extra={"$id": "urn:crest:flow-schema"},
    )


Group.model_rebuild()
Trigger.model_rebuild()


def json_schema() -> dict[str, Any]:
    schema = FlowFile.model_json_schema(by_alias=True, mode="validation")
    return {"$schema": "https://json-schema.org/draft/2020-12/schema", **schema}
