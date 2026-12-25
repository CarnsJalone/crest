from pydantic import BaseModel


class ContactUpdate(BaseModel):
    name: str | None = None
    phone: str | None = None
