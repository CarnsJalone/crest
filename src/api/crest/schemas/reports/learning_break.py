from pydantic import BaseModel


class LearningBreak(BaseModel):
    """A break with too few rated runs to rank."""

    id: str
    name: str
    n: int
