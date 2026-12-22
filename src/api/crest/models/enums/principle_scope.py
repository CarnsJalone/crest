"""PrincipleScope: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class PrincipleScope(StrEnum):
    BREAK = "break"  # shown with the breaks that list it
    GLOBAL = "global"  # shown everywhere, behind "Remember why"
