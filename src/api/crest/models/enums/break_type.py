"""BreakType: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class BreakType(StrEnum):
    """How a break is done. Each type has one strategy on the API and one view in the app."""

    GUIDED_INSTRUCTIONS = "guided-instructions"  # read it, or follow its steps, then "Done"
    GAME = "game"  # a short game that fills the screen until the timer ends
    BACKGROUND_TASK = "background-task"  # go do it away from the screen; a timer brings you back
    TRUSTED_CONTACT = "trusted-contact"  # text someone you chose; offered per person
