from datetime import date, datetime

from pydantic import BaseModel, ConfigDict

from crest.models.enums import NodeKind, Prompt


class Orm(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class ProfileOut(Orm):
    name: str
    timezone: str
    default_timer_seconds: int
    check_back_minutes: int


class GreetingOut(BaseModel):
    text: str


class ReasonOut(Orm):
    id: str
    text: str


class RuleStatus(BaseModel):
    rule_id: str
    label: str
    counter: str
    min_interval_days: int
    last_mark_at: datetime | None
    days_since: int | None  # calendar days in the profile timezone; "Day 2 of 3" = 2 of 3
    allowed: bool
    next_allowed_on: date | None


class NodeOut(BaseModel):
    id: str
    kind: NodeKind
    title: str
    detail: str | None = None
    icon: str | None = None
    timer_seconds: int | None = None
    prompts: list[Prompt] = []
    gate: RuleStatus | None = None
    children: list["NodeOut"] = []


class NodeDetail(BaseModel):
    node: NodeOut
    actions: list[NodeOut]  # every action below this node, flat and de-duplicated, in order


class TreeOut(BaseModel):
    flow_version_id: int
    triggers: list[NodeOut]


class RandomPick(BaseModel):
    action: NodeOut
    candidates: int


class FlowIssueOut(BaseModel):
    pointer: str
    message: str


class ValidationOut(BaseModel):
    valid: bool
    errors: list[FlowIssueOut]
    warnings: list[FlowIssueOut]
