from typing import Any, Literal

from pydantic import BaseModel, Field

from crest.schemas.break_type_out import BreakTypeOut

Kind = Literal["crest", "swell", "break", "principle"]
ItemKind = Literal["swell", "break", "principle"]


class ShapeIssue(BaseModel):
    item: str = Field(description="`<kind>:<id>` of the item the problem is in")
    field: str = Field(description="JSON pointer inside the item, or empty for the whole item")
    message: str
    severity: Literal["error", "warning"] = "error"


class ShapeItem(BaseModel):
    kind: Kind
    id: str
    origin: Literal["builtin", "file", "app"]
    position: int
    data: dict[str, Any]
    status: Literal["ok", "set_aside"] = Field(
        default="ok", description="`set_aside`: invalid right now, so it is not in use"
    )
    links: list[str] = Field(
        default_factory=list,
        description="Effective outgoing links as `kind:id` (a swell's breaks, a break's "
        "principles), joined from both ends; empty when set aside",
    )
    joined: list[str] = Field(
        default_factory=list, description="The part of `links` added from the other end"
    )
    removable: list[str] = Field(
        default_factory=list,
        description="The part of `links` that can be removed in the app (links made here); the "
        "rest are written in your config files or built into crest",
    )


class ShapeItems(BaseModel):
    crest: ShapeItem
    swells: list[ShapeItem]
    breaks: list[ShapeItem]
    principles: list[ShapeItem]


class ShapeOverview(BaseModel):
    mode: Literal["files", "app"]
    writable: bool
    config_dir: str
    using_examples: bool
    items: ShapeItems
    issues: list[ShapeIssue]
    break_types: list[BreakTypeOut]  # the usable break types and their default button texts


class PreviewIn(BaseModel):
    kind: Kind
    data: dict[str, Any]


class PreviewOut(BaseModel):
    path: str
    yaml_: str = Field(alias="yaml", serialization_alias="yaml")
    issues: list[ShapeIssue]

    model_config = {"populate_by_name": True}


class ExportFile(BaseModel):
    path: str
    yaml_: str = Field(alias="yaml", serialization_alias="yaml")

    model_config = {"populate_by_name": True}


class ExportOut(BaseModel):
    status: Literal["success"] = "success"
    mode: Literal["files", "app"]
    scope: Literal["all", "app"] = "all"
    files: list[ExportFile]
    zip_url: str
    directions: list[str]


ExportScope = Literal["all", "app"]


class OrderIn(BaseModel):
    ids: list[str]


class LinkIn(BaseModel):
    """Join two items: `from` (a swell or a break) takes `to` (a break or a principle)."""

    from_: str = Field(
        alias="from", serialization_alias="from", description="`swell:<id>` or `break:<id>`"
    )
    to: str = Field(description="`break:<id>` or `principle:<id>`")

    model_config = {"populate_by_name": True}
