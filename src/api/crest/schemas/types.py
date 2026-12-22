"""Annotated aliases shared by several schema modules."""

from typing import Annotated

from pydantic import Field

Intensity = Annotated[int, Field(ge=1, le=10)]
Slug = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$", max_length=64)]
Text = Annotated[str, Field(min_length=1, max_length=2000)]
