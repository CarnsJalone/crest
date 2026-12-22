"""ConfigSource: a closed vocabulary shared by the DB, the API and the config files."""

from enum import StrEnum


class ConfigSource(StrEnum):
    FILE = "file"
    EDITOR_EXPORT = "editor-export"
    BUILTIN = "builtin"
