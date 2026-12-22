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
    files: list[ExportFile]
    zip_url: str
    directions: list[str]


class OrderIn(BaseModel):
    ids: list[str]
