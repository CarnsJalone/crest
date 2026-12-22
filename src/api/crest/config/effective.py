"""The config the app runs on: the files plus whatever was made in the app (Shape).

Three layers. Files win over built-ins (a file with a built-in's id replaces it), and built-ins win
over app items (an app item with a taken id is skipped). Display order is files, then items made in
the app (by position), then the built-ins that were not replaced.
The merged result goes through the same validator as a config directory, so references can cross
origins (an app swell can list a file break).

The files stand alone, but app items fit around them: a reference from an app item to an id that
is gone is left out of the effective config (the stored data is untouched, so the link returns
with the item), and an app item that is still invalid is set aside (not synced, shown in Shape as
needing a fix). Only errors in the files and built-ins stop the app.
"""

import hashlib
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any, Literal

from crest.config.loader import FOLDERS
from crest.config.validator import (
    ConfigBundle,
    ConfigIssue,
    ItemSet,
    Severity,
    joined,
    validate_payload,
)

Origin = Literal["builtin", "file", "app"]
Mode = Literal["files", "app"]
ITEM_KINDS = ("swell", "break", "principle")
LINK_KIND = "link"  # `config_item` rows holding a link made in the app between two locked items
# (owner kind, target kind) pairs a link may join, and the field of the owner that lists the target
LINK_PAIRS = {("swell", "break"): "breaks", ("break", "principle"): "principles"}


def link_id(owner: str, target: str) -> str:
    """The id of an app link: stable for the pair, short enough for a slug column.
    `owner` and `target` are `kind:id`."""
    return "lnk-" + hashlib.sha256(f"{owner}>{target}".encode()).hexdigest()[:16]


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
    """One item of the merged config, in display order. `data` is always what was stored."""

    kind: str
    id: str
    origin: Origin
    data: dict[str, Any]


Key = tuple[str, str]  # (kind, id)


@dataclass(frozen=True)
class Effective:
    bundle: ConfigBundle | None  # without the items that were set aside
    items: list[Placed]  # swells, then breaks, then principles; the crest row is separate
    crest_origin: Origin
    issues: list[ConfigIssue]  # errors and warnings, pointers already mapped to `kind:id`
    # App items left out because they are invalid, with why. Not counted in `errors`.
    set_aside: dict[Key, list[ConfigIssue]] = field(default_factory=dict)

    @property
    def errors(self) -> list[ConfigIssue]:
        return [i for i in self.issues if i.severity is Severity.ERROR]


def _dump(model: Any, *, full: bool = False) -> dict[str, Any]:
    return (
        model.model_dump(mode="json")
        if full
        else model.model_dump(mode="json", exclude_defaults=True)
    )


# Which fields of an item name other items, and of what kind.
REF_FIELDS: dict[str, dict[str, str]] = {
    "swell": {"breaks": "break"},
    "break": {"principles": "principle", "swells": "swell"},
    "principle": {"breaks": "break"},
}


def _drop_gone_refs(
    p: Placed, known: dict[str, set[str]]
) -> tuple[dict[str, Any], list[ConfigIssue]]:
    """An app item's data without refs to ids that are gone, and a note for each one left out."""
    out = p.data
    notes: list[ConfigIssue] = []
    for name, target in REF_FIELDS[p.kind].items():
        refs = p.data.get(name)
        if not isinstance(refs, list):
            continue
        keep: list[Any] = []
        for j, ref in enumerate(refs):
            ref_id = ref.get("id") if isinstance(ref, dict) else None
            if isinstance(ref_id, str) and ref_id not in known[target]:
                msg = f"/{name}/{j}/id: {target} {ref_id!r} is gone, so it is left out"
                notes.append(ConfigIssue(f"{p.kind}:{p.id}", msg, Severity.WARNING))
            else:
                keep.append(ref)
        if len(keep) != len(refs):
            out = {**out, name: keep}
    return out, notes


def merge(
    file_bundle: ConfigBundle | None,
    app_items: Iterable[AppItem],
    *,
    require_swell: bool,
    builtin: ItemSet | None = None,
    file_crest: bool = True,
    strict: Key | None = None,
) -> Effective:
    """Merge, fit the app items around the files, validate, and translate pointers to `kind:id`.

    `file_crest` says whether the files held a `crest.yaml`; without one the settings come from
    the app. `strict` names one app item (the one being saved) that is never fitted or set aside:
    its bad refs stay errors, so a write can be refused.
    """
    app = list(app_items)
    crest_row = next((a for a in app if a.kind == "crest"), None)
    if file_bundle is not None and file_crest:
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

    aside: dict[Key, list[ConfigIssue]] = {}
    while True:
        active = [p for p in placed if (p.kind, p.id) not in aside]
        known = {k: {p.id for p in active if p.kind == k} for k in ITEM_KINDS}
        notes: list[ConfigIssue] = []
        payload: dict[str, Any] = {"crest": crest}
        for kind in ITEM_KINDS:
            rows: list[dict[str, Any]] = []
            for p in active:
                if p.kind != kind:
                    continue
                if p.origin == "app" and (p.kind, p.id) != strict:
                    data, found = _drop_gone_refs(p, known)
                    notes += found
                    rows.append(data)
                else:
                    rows.append(p.data)
            payload[FOLDERS[kind]] = rows
        bundle, raw = validate_payload(payload, require_swell=require_swell)
        issues = [_locate(i, active) for i in raw] + notes
        failing = {
            (i.where.partition(":")[0], i.where.partition(":")[2])
            for i in issues
            if i.severity is Severity.ERROR
        }
        fresh = {
            (p.kind, p.id)
            for p in active
            if p.origin == "app" and (p.kind, p.id) != strict and (p.kind, p.id) in failing
        }
        if not fresh:
            break
        for key in fresh:
            aside[key] = [
                i
                for i in issues
                if i.where == f"{key[0]}:{key[1]}" and (i.severity is Severity.ERROR or i in notes)
            ]
    if bundle is not None:
        links, notes = _app_links(app, bundle)
        issues += notes
        bundle = bundle.model_copy(update={"links": links})
    return Effective(
        bundle=bundle,
        items=placed,
        crest_origin=crest_origin,
        issues=issues,
        set_aside=aside,
    )


def _app_links(
    app: list[AppItem], bundle: ConfigBundle
) -> tuple[list[tuple[str, str]], list[ConfigIssue]]:
    """The links made in the app that still add something, in creation order, plus a note for each
    one left out: an end is gone or set aside, or an item already holds the link."""
    have = {
        *(f"swell:{s.id}" for s in bundle.swells),
        *(f"break:{b.id}" for b in bundle.breaks),
        *(f"principle:{p.id}" for p in bundle.principles),
    }
    full = joined(bundle)
    held = {(f"swell:{s.id}", f"break:{r.id}") for s in full.swells for r in s.breaks} | {
        (f"break:{b.id}", f"principle:{r.id}") for b in full.breaks for r in b.principles
    }
    out: list[tuple[str, str]] = []
    notes: list[ConfigIssue] = []
    rows = sorted((a for a in app if a.kind == LINK_KIND), key=lambda a: (a.position, a.id))
    for row in rows:
        pair = (str(row.data.get("from", "")), str(row.data.get("to", "")))
        where = f"{LINK_KIND}:{row.id}"
        if not all(end in have for end in pair):
            gone = next(end for end in pair if end not in have)
            msg = f"{gone} is gone, so this link is left out"
            notes.append(ConfigIssue(where, msg, Severity.WARNING))
        elif pair in held or pair in out:
            msg = f"{pair[0]} already lists {pair[1]}, so this link adds nothing"
            notes.append(ConfigIssue(where, msg, Severity.WARNING))
        else:
            out.append(pair)
    return out, notes


_POINTER = re.compile(r"^/(swells|breaks|principles)/(\d+)(/.*)?$")
_PLURAL = {v: k for k, v in FOLDERS.items()}


def _locate(issue: ConfigIssue, placed: list[Placed]) -> ConfigIssue:
    """`placed` is the list that went into the payload, so a pointer's index lines up."""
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
