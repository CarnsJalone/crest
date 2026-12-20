"""Importing this package registers every table on Base.metadata (needed by autogenerate)."""

from api.crest.models.base import Base, utcnow
from api.crest.models.config import (
    Break,
    BreakPrinciple,
    ConfigVersion,
    Greeting,
    Principle,
    Profile,
    Swell,
    SwellBreak,
)
from api.crest.models.tracking import EventType, SessionEvent, Slip, UrgeSession

__all__ = [
    "Base",
    "Break",
    "BreakPrinciple",
    "ConfigVersion",
    "EventType",
    "Greeting",
    "Principle",
    "Profile",
    "SessionEvent",
    "Slip",
    "Swell",
    "SwellBreak",
    "UrgeSession",
    "utcnow",
]
