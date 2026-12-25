"""Whether crest is running inside a container."""

from pathlib import Path


def in_container() -> bool:
    return Path("/.dockerenv").exists() or Path("/run/.containerenv").exists()
