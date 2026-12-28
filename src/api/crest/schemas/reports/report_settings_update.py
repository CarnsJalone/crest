from pydantic import BaseModel


class ReportSettingsUpdate(BaseModel):
    show_days_since_slip: bool | None = None  # None leaves it
    first_break_id: str | None = None  # left out leaves it; null clears it
