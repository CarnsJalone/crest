"""NoteSource: where a next-time note was written."""

from enum import StrEnum


class NoteSource(StrEnum):
    RIDDEN = "ridden"  # after riding the wave out
    SLIP = "slip"
