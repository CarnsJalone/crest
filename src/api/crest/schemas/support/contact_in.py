from pydantic import BaseModel


class ContactIn(BaseModel):
    name: str
    phone: str
