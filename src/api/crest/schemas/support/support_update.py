from pydantic import BaseModel


class SupportUpdate(BaseModel):
    reach_out_enabled: bool | None = None
    prepopulate: bool | None = None
    message: str | None = None  # blank resets to the default; None leaves it
