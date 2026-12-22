"""SessionEntry: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class SessionEntry(StrEnum):
    OK_CHECKIN = "ok_checkin"  # "I'm OK right now"
    CRAVING = "craving"  # "Riding a wave"
