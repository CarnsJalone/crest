from pydantic import BaseModel


class ClearDays(BaseModel):
    days: int
    clear: int  # days with no slip logged
