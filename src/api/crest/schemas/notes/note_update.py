from pydantic import BaseModel


class NoteUpdate(BaseModel):
    text: str | None = None
    hidden: bool | None = None
