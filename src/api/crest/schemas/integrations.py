from datetime import datetime
from typing import Annotated, Any

from pydantic import BaseModel, Field

from crest.schemas.config import Orm


class KindOut(BaseModel):
    kind: str
    category: str
    label: str
    config_schema: dict[str, Any]  # JSON Schema of the kind's settings; the app builds a form
    secrets: list[str]  # which fields are secret (never returned once saved)


class IntegrationOut(Orm):
    id: str
    category: str
    kind: str
    name: str
    enabled: bool
    config: dict[str, Any]  # secrets shown as "********"
    created_at: datetime
    updated_at: datetime
    last_test_at: datetime | None
    last_error: str | None


class IntegrationCreate(BaseModel):
    kind: Annotated[str, Field(min_length=1, max_length=32)]
    name: Annotated[str, Field(min_length=1, max_length=100)]
    enabled: bool = True
    config: dict[str, Any]


class IntegrationUpdate(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=100)] | None = None
    enabled: bool | None = None
    # A secret sent back as "********" (or left out) keeps what is saved.
    config: dict[str, Any] | None = None


class TestOut(BaseModel):
    __test__ = False  # not a pytest class

    ok: bool
    error: str | None = None
