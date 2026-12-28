from pydantic import BaseModel


class SwellCount(BaseModel):
    id: str
    name: str
    count: int
