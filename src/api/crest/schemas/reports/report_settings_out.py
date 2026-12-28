from pydantic import BaseModel


class ReportSettingsOut(BaseModel):
    show_days_since_slip: bool
    first_break_id: str | None
