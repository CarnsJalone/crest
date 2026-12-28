from pydantic import BaseModel


class EasedBreak(BaseModel):
    """The break that has eased this person's waves most."""

    id: str
    name: str
    eases: float  # points off, on average
    is_first: bool  # already at the top of the lists that offer it
