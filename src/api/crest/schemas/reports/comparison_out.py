from typing import Literal

from pydantic import BaseModel, Field

from crest.schemas.reports.window_avg import WindowAvg

ComparisonKind = Literal["smaller", "rougher", "steady"]
ComparisonBaseline = Literal["first", "before"]


class ComparisonOut(BaseModel):
    """The last four weeks beside an earlier four (`baseline`)."""

    kind: ComparisonKind
    baseline: ComparisonBaseline
    from_: WindowAvg = Field(serialization_alias="from")
    to: WindowAvg
