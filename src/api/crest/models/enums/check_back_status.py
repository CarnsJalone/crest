"""CheckBackStatus: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class CheckBackStatus(StrEnum):
    PENDING = "pending"
    DISPATCHED = "dispatched"  # claimed for delivery outside the app
    RESOLVED = "resolved"  # answered, snoozed, or the wave closed
    CANCELLED = "cancelled"  # superseded (a break was started or extended)
