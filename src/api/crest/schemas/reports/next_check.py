from datetime import datetime

from pydantic import BaseModel

from crest.schemas.plans.when import When


class NextCheck(BaseModel):
    """When a check-in planned for the busiest part of the day would come."""

    hour: int
    due_at: datetime
    when: When
