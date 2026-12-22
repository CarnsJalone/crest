"""The config the app runs on: the files plus whatever was made in the app (Shape).

Three layers. Files win over built-ins (a file with a built-in's id replaces it), and built-ins win
over app items (an app item with a taken id is skipped). Display order is files, then items made in
the app (by position), then the built-ins that were not replaced.
The merged result goes through the same validator as a config directory, so references can cross
origins (an app swell can list a file break).
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any, Literal

from crest.config.loader import FOLDERS
from crest.config.validator import (
    ConfigBundle,
    ConfigIssue,
    ItemSet,
    Severity,
    validate_payload,
)

Origin = Literal["builtin", "file", "app"]
Mode = Literal["files", "app"]
ITEM_KINDS = ("swell", "break", "principle")

# What an app-mode install starts with, until the user edits it in Shape.
DEFAULT_CREST: dict[str, Any] = {
    "profile": {"name": "friend", "timezone": "UTC"},
    "greetings": ["Welcome back. No rush."],
    "check_back_minutes": 15,
    "break_minutes": 3,
}


@dataclass(frozen=True)
class AppItem:
    kind: str
    id: str
    position: int
    data: dict[str, Any]


@dataclass(frozen=True)
class Placed:
    """One item of the merged config, in display order."""

    kind: str
    id: str
    origin: Origin
    data: dict[str, Any]


@dataclass(frozen=True)
class Effective:
    bundle: ConfigBundle | None
    items: list[Placed]  # swells, then breaks, then principles; the crest row is separate
    crest_origin: Origin
    issues: list[ConfigIssue]  # errors and warnings, pointers already mapped to `kind:id`

    @property
    def errors(self) -> list[ConfigIssue]:
        return [i for i in self.issues if i.severity is Severity.ERROR]


def _dump(model: Any, *, full: bool = False) -> dict[str, Any]:
    return (
        model.model_dump(mode="json")
        if full
        else model.model_dump(mode="json", exclude_defaults=True)
    )


def merge(
    file_bundle: ConfigBundle | None,
    app_items: Iterable[AppItem],
    *,
    require_swell: bool,
    builtin: ItemSet | None = None,
) -> Effective:
    """Merge, validate, and translate issue pointers to `kind:id` + a field path."""
    app = list(app_items)
    crest_row = next((a for a in app if a.kind == "crest"), None)
    if file_bundle is not None:
        crest, crest_origin = _dump(file_bundle.crest, full=True), "file"
    else:
        crest, crest_origin = (crest_row.data if crest_row else DEFAULT_CREST), "app"

    placed: list[Placed] = []
    files = {
        "swell": file_bundle.swells if file_bundle else [],
        "break": file_bundle.breaks if file_bundle else [],
        "principle": file_bundle.principles if file_bundle else [],
    }
    shipped = {
        "swell": builtin.swells if builtin else [],
        "break": builtin.breaks if builtin else [],
        "principle": builtin.principles if builtin else [],
    }
    for kind in ITEM_KINDS:
        placed += [Placed(kind, it.id, "file", _dump(it)) for it in files[kind]]
        from_files = {it.id for it in files[kind]}
        built = [it for it in shipped[kind] if it.id not in from_files]
        mine = sorted((a for a in app if a.kind == kind), key=lambda a: (a.position, a.id))
        taken = from_files | {it.id for it in built}
        placed += [Placed(kind, a.id, "app", a.data) for a in mine if a.id not in taken]
        placed += [Placed(kind, it.id, "builtin", _dump(it)) for it in built]

    payload: dict[str, Any] = {"crest": crest}
    for kind in ITEM_KINDS:
        payload[FOLDERS[kind]] = [p.data for p in placed if p.kind == kind]
    bundle, raw = validate_payload(payload, require_swell=require_swell)
    return Effective(
        bundle=bundle,
        items=placed,
        crest_origin=crest_origin,
        issues=[_locate(i, placed) for i in raw],
    )


_POINTER = re.compile(r"^/(swells|breaks|principles)/(\d+)(/.*)?$")
_PLURAL = {v: k for k, v in FOLDERS.items()}


def _locate(issue: ConfigIssue, placed: list[Placed]) -> ConfigIssue:
    """`/swells/2/breaks/0/id` -> where `swell:<id>`, message `/breaks/0/id: ...`."""
    m = _POINTER.match(issue.where)
    if issue.where.startswith("/crest"):
        field = issue.where.removeprefix("/crest")
        return ConfigIssue(
            "crest:crest", f"{field}: {issue.message}" if field else issue.message, issue.severity
        )
    if not m:
        return issue
    kind = _PLURAL[m.group(1)]
    index = int(m.group(2))
    items = [p for p in placed if p.kind == kind]
    where = f"{kind}:{items[index].id}" if index < len(items) else issue.where
    field = m.group(3) or ""
    message = f"{field}: {issue.message}" if field else issue.message
    return ConfigIssue(where, message, issue.severity)
