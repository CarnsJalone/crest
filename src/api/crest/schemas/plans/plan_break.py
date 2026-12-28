from pydantic import BaseModel


class PlanBreak(BaseModel):
    id: str
    name: str
