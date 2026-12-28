from pydantic import BaseModel


class RankedBreak(BaseModel):
    id: str
    name: str
    eases: float
    n: int  # rated runs
