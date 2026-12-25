"""SessionEntry: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class SessionEntry(StrEnum):
    OK_CHECKIN = "ok_checkin"  # "Waters are calm right now"
    CRAVING = "craving"  # "There's a wave swelling" and "I'm about to capsize"
