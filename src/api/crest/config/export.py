"""Turn a bundle back into config files: `crest.yaml` and `<folder>/<NN>.<id>.<kind>.yaml`."""

from typing import Any

import yaml

from crest.config.loader import FOLDERS
from crest.config.validator import ConfigBundle

SCHEMA_PATH = "/api/v1/config/schema"


def filename(kind: str, item_id: str, rank: int) -> str:
    """`rank` is zero-based; the numeric prefix is (rank + 1) x 10, at least two digits."""
    return f"{FOLDERS[kind]}/{(rank + 1) * 10:02d}.{item_id}.{kind}.yaml"


def to_yaml(kind: str, data: dict[str, Any], schema_base: str) -> str:
    """One document with a modeline, so editors validate it against this server's schema."""
    body = yaml.safe_dump(data, sort_keys=False, allow_unicode=True, width=100)
    return f"# yaml-language-server: $schema={schema_base}{SCHEMA_PATH}/{kind}\n{body}"


def export_files(
    bundle: ConfigBundle,
    schema_base: str,
    *,
    with_crest: bool = True,
    offsets: dict[str, int] | None = None,
    paths: dict[tuple[str, str], str] | None = None,
) -> dict[str, str]:
    """{relative path: yaml text}. `offsets` (items per kind already in the files) continue the
    file numbers, so a partial export sorts after what is there; `with_crest=False` omits
    `crest.yaml` (the files own the settings). `paths` keeps an item under a given path (a file it
    replaces) instead of numbering it."""
    offsets = offsets or {}
    paths = paths or {}
    files: dict[str, str] = {}
    if with_crest:
        files["crest.yaml"] = to_yaml("crest", bundle.crest.model_dump(mode="json"), schema_base)
    for kind, items in (
        ("swell", bundle.swells),
        ("break", bundle.breaks),
        ("principle", bundle.principles),
    ):
        rank = offsets.get(kind, 0)
        for item in items:
            data = item.model_dump(mode="json", exclude_defaults=True)
            if (kind, item.id) in paths:
                files[paths[(kind, item.id)]] = to_yaml(kind, data, schema_base)
                continue
            files[filename(kind, item.id, rank)] = to_yaml(kind, data, schema_base)
            rank += 1
    return files
