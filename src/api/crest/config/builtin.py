"""The swells, breaks and principles that ship inside crest (`crest/builtin/`).

They are the bottom layer of every config: files and app items sit above them and a file with the
same id replaces one. They are read from disk once; tests pass another `root` to try variants.
"""

from functools import cache
from pathlib import Path

from crest.config.validator import ConfigIssue, ConfigValidationError, ItemSet, validate_dir

BUILTIN_DIR = Path(__file__).resolve().parent.parent / "builtin"


def load_builtin(root: Path | None = None) -> ItemSet:
    """Validate and read the built-in items. Raises ConfigValidationError on any problem."""
    return _load(root or BUILTIN_DIR) if root else _load_default()


@cache
def _load_default() -> ItemSet:
    return _load(BUILTIN_DIR)


def _load(root: Path) -> ItemSet:
    try:
        loaded = validate_dir(root, require_crest=False)
    except ConfigValidationError as e:
        raise ConfigValidationError(
            [ConfigIssue(f"builtin/{i.where}", i.message, i.severity) for i in e.issues]
        ) from e
    if loaded.warnings:
        raise ConfigValidationError(
            [ConfigIssue(f"builtin/{w.where}", w.message, w.severity) for w in loaded.warnings]
        )
    b = loaded.bundle
    return ItemSet(swells=b.swells, breaks=b.breaks, principles=b.principles)
