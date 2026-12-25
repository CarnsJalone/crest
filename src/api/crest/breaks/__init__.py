"""Break types (strategy pattern). Add a type: one class here, one view in the app."""

from crest.breaks.background import BackgroundTask
from crest.breaks.base import BreakContext, BreakStart, BreakStrategy
from crest.breaks.game import Game
from crest.breaks.guided import GuidedInstructions
from crest.breaks.trusted_contact import TrustedContactBreak
from crest.models.enums.break_type import BreakType

REGISTRY: dict[BreakType, BreakStrategy] = {
    s.type: s for s in (GuidedInstructions(), BackgroundTask(), Game(), TrustedContactBreak())
}

__all__ = ["REGISTRY", "BreakContext", "BreakStart", "BreakStrategy"]
