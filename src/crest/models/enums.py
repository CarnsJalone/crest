"""Closed vocabularies shared by the DB, the API and the flow file. One definition each (DRY)."""

from enum import StrEnum


class NodeKind(StrEnum):
    TRIGGER = "trigger"  # top-level choice on the craving screen
    GROUP = "group"  # nested sub-step that holds more nodes
    ACTION = "action"  # a leaf: the thing you actually do


class Prompt(StrEnum):
    """Inline prompts an action screen can show."""

    HALT = "halt"
    JOURNAL = "journal"
    INTENSITY = "intensity"


class SessionEntry(StrEnum):
    OK_CHECKIN = "ok_checkin"  # "I'm OK right now"
    CRAVING = "craving"  # "Riding a wave"


class SessionOutcome(StrEnum):
    OK = "ok"  # check-ins close immediately with this
    RODE_IT_OUT = "rode_it_out"
    SLIPPED = "slipped"
    ABANDONED = "abandoned"  # never closed; set when the next session starts


class EventTypeCode(StrEnum):
    """Rows of the `event_type` lookup table; synced into the DB at startup (source of truth)."""

    NODE_VIEWED = "node_viewed"
    ACTION_CHOSEN = "action_chosen"
    RANDOM_PICK = "random_pick"
    TIMER_STARTED = "timer_started"
    TIMER_COMPLETED = "timer_completed"
    INTENSITY_RATED = "intensity_rated"
    HALT_RECORDED = "halt_recorded"
    REASON_VIEWED = "reason_viewed"
    NOTE_ADDED = "note_added"
    SLIP_LOGGED = "slip_logged"
    COUNTER_MARKED = "counter_marked"


class FlowSource(StrEnum):
    FILE = "file"
    EDITOR_EXPORT = "editor-export"
