from pydantic import BaseModel, Field


class PlanIn(BaseModel):
    hour: int = Field(ge=0, le=23)
    break_id: str | None = None  # None: "Decide when it comes"
