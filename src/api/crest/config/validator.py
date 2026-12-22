"""Load + validate the config. Every problem is reported with its file and field, all at once."""

import hashlib
import json
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

from pydantic import BaseModel, ValidationError

from crest.config.loader import FOLDERS, load_dir
from crest.config.loader import KINDS as ITEM_KINDS
from crest.config.model import KINDS, Break, CrestFile, Principle, Profile, Swell


class Severity(StrEnum):
    ERROR = "error"
    WARNING = "warning"


@dataclass(frozen=True)
class ConfigIssue:
    where: str  # a file (directory loads) or a JSON pointer (API payloads)
    message: str
    severity: Severity = Severity.ERROR

    def __str__(self) -> str:
        return f"{self.severity}: {self.where}: {self.message}"


class ConfigBundle(BaseModel):
    """Everything the app needs, already ordered for display."""

    crest: CrestFile
    swells: list[Swell]
    breaks: list[Break]
    principles: list[Principle]

    def canonical_sha256(self) -> str:
        blob = json.dumps(self.model_dump(mode="json"), sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(blob.encode()).hexdigest()


@dataclass(frozen=True)
class ItemSet:
    """Items without a `crest.yaml`: the built-ins that sit under every config."""

    swells: list[Swell]
    breaks: list[Break]
    principles: list[Principle]


# Stands in for crest.yaml when a directory holds only items (the built-ins).
PLACEHOLDER_CREST = CrestFile(profile=Profile(name="builtin"), greetings=["builtin"])


def layer(bundle: ConfigBundle, base: ItemSet | None) -> ConfigBundle:
    """The bundle with `base` underneath: a base item is dropped when the bundle has its id."""
    if base is None:
        return bundle

    def under[T: (Swell, Break, Principle)](upper: list[T], lower: list[T]) -> list[T]:
        have = {i.id for i in upper}
        return [*upper, *(i for i in lower if i.id not in have)]

    return ConfigBundle(
        crest=bundle.crest,
        swells=under(bundle.swells, base.swells),
        breaks=under(bundle.breaks, base.breaks),
        principles=under(bundle.principles, base.principles),
    )


@dataclass
class LoadedConfig:
    bundle: ConfigBundle
    sha256: str
    warnings: list[ConfigIssue] = field(default_factory=list)


class ConfigValidationError(Exception):
    def __init__(self, issues: list[ConfigIssue]):
        self.issues = issues
        super().__init__("\n".join(str(i) for i in issues))


Entry = tuple[str, Any]  # (where, raw data)
Locate = Callable[[str, int], str]  # (kind, index) -> where


def _build(
    entries: dict[str, list[Entry]], *, pointers: bool, require_crest: bool = True
) -> tuple[ConfigBundle | None, list[ConfigIssue]]:
    """Structural validation of every raw document -> a bundle, or all structural issues."""
    issues: list[ConfigIssue] = []
    built: dict[str, list[Any]] = {k: [] for k in KINDS}
    for kind, items in entries.items():
        for where, data in items:
            try:
                built[kind].append(KINDS[kind].model_validate(data))
            except ValidationError as e:
                for err in e.errors():
                    path = "/" + "/".join(str(p) for p in err["loc"]) if err["loc"] else ""
                    if pointers:  # API payloads: the pointer is the location
                        issues.append(ConfigIssue(where + path, err["msg"]))
                    else:  # files: location is the file, the field goes in the message
                        issues.append(
                            ConfigIssue(where, f"{path}: {err['msg']}" if path else err["msg"])
                        )
    if issues:
        return None, issues
    if not built["crest"] and require_crest:
        return None, [ConfigIssue("crest.yaml", "missing")]
    bundle = ConfigBundle(
        crest=built["crest"][0] if built["crest"] else PLACEHOLDER_CREST,
        swells=built["swell"],
        breaks=built["break"],
        principles=built["principle"],
    )
    return bundle, []


def semantic_issues(
    bundle: ConfigBundle, locate: Locate, *, require_swell: bool = True
) -> list[ConfigIssue]:
    issues: list[ConfigIssue] = []
    if require_swell and not bundle.swells:
        issues.append(ConfigIssue("swells", "at least one swell is required"))

    for kind, items in (
        ("swell", bundle.swells),
        ("break", bundle.breaks),
        ("principle", bundle.principles),
    ):
        first: dict[str, int] = {}
        for i, item in enumerate(items):
            if item.id in first:
                issues.append(
                    ConfigIssue(
                        locate(kind, i),
                        f"duplicate {kind} id {item.id!r} (also in {locate(kind, first[item.id])})",
                    )
                )
            first.setdefault(item.id, i)

    def check_refs(kind: str, i: int, listing: str, refs: list[Any], known: set[str]) -> None:
        target = {"breaks": "break", "principles": "principle"}[listing]
        seen: set[str] = set()
        for j, ref in enumerate(refs):
            if ref.id not in known:
                issues.append(
                    ConfigIssue(locate(kind, i), f"/{listing}/{j}/id: unknown {target} {ref.id!r}")
                )
            elif ref.id in seen:
                issues.append(
                    ConfigIssue(locate(kind, i), f"/{listing}/{j}/id: {ref.id!r} is listed twice")
                )
            seen.add(ref.id)

    break_ids = {b.id for b in bundle.breaks}
    principle_ids = {p.id for p in bundle.principles}
    for i, s in enumerate(bundle.swells):
        check_refs("swell", i, "breaks", s.breaks, break_ids)
    for i, b in enumerate(bundle.breaks):
        check_refs("break", i, "principles", b.principles, principle_ids)
    return issues


def warnings_for(bundle: ConfigBundle, locate: Locate) -> list[ConfigIssue]:
    out: list[ConfigIssue] = []
    used_breaks = {r.id for s in bundle.swells for r in s.breaks}
    used_principles = {r.id for b in bundle.breaks for r in b.principles}
    scope = {p.id: p.scope for p in bundle.principles}
    for i, b in enumerate(bundle.breaks):
        if b.id not in used_breaks:
            out.append(ConfigIssue(locate("break", i), "never used by any swell", Severity.WARNING))
        for j, r in enumerate(b.principles):
            if scope.get(r.id) == "global":
                msg = f"/principles/{j}/id: {r.id!r} is global, so it already shows everywhere"
                out.append(ConfigIssue(locate("break", i), msg, Severity.WARNING))
    for i, p in enumerate(bundle.principles):
        if p.scope == "break" and p.id not in used_principles:
            msg = "scope is 'break' but no break lists it, so it never shows"
            out.append(ConfigIssue(locate("principle", i), msg, Severity.WARNING))
    return out


def _locator(own: dict[str, list[str]], combined: ConfigBundle, base: ItemSet | None) -> Locate:
    """Where item `i` of the layered bundle lives: its own location, or `builtin:<id>`."""
    lists = {"swell": combined.swells, "break": combined.breaks, "principle": combined.principles}

    def locate(kind: str, i: int) -> str:
        return own[kind][i] if i < len(own[kind]) else f"builtin:{lists[kind][i].id}"

    return locate


def validate_dir(
    root: Path, base: ItemSet | None = None, *, require_crest: bool = True
) -> LoadedConfig:
    """Validate a config directory. `base` (the built-ins) lets its items reference those too.

    The returned bundle holds only what the directory defines; layering happens in `effective`.
    """
    docs, problems = load_dir(root, require_crest=require_crest)
    issues = [ConfigIssue(p.path, p.message) for p in problems]

    entries: dict[str, list[Entry]] = {k: [] for k in KINDS}
    paths: dict[str, list[str]] = {k: [] for k in KINDS}
    stems: dict[str, str] = {}
    for d in sorted(docs, key=lambda d: d.order):
        if not isinstance(d.data, dict):
            issues.append(ConfigIssue(d.path, "expected a mapping at the top level"))
            continue
        entries[d.kind].append((d.path, d.data))
        paths[d.kind].append(d.path)
        stems[d.path] = d.stem

    bundle, structural = _build(entries, pointers=False, require_crest=require_crest)
    issues.extend(structural)
    if bundle is None:
        raise ConfigValidationError(issues)

    combined = layer(bundle, base)
    locate = _locator(paths, combined, base)
    issues.extend(semantic_issues(combined, locate, require_swell=require_crest))
    if issues:
        raise ConfigValidationError(issues)
    # Built-ins have their own tests; only report what the directory itself caused.
    warnings = [w for w in warnings_for(combined, locate) if not w.where.startswith("builtin:")]
    for kind, items in (
        ("swell", bundle.swells),
        ("break", bundle.breaks),
        ("principle", bundle.principles),
    ):
        for i, item in enumerate(items):
            if (stem := stems[locate(kind, i)]) != item.id:
                msg = f"filename says {stem!r} but the id is {item.id!r}"
                warnings.append(ConfigIssue(locate(kind, i), msg, Severity.WARNING))
    return LoadedConfig(bundle, bundle.canonical_sha256(), warnings)


def validate_payload(
    data: Any, *, require_swell: bool = True, base: ItemSet | None = None
) -> tuple[ConfigBundle | None, list[ConfigIssue]]:
    """Validate `{crest, swells[], breaks[], principles[]}`; issues carry JSON pointers."""
    if not isinstance(data, dict):
        return None, [ConfigIssue("", "expected an object")]
    entries: dict[str, list[Entry]] = {
        "crest": [("/crest", data["crest"])] if "crest" in data else []
    }
    for kind, key in zip(ITEM_KINDS, FOLDERS.values(), strict=True):
        items = data.get(key, [])
        if not isinstance(items, list):
            return None, [ConfigIssue(f"/{key}", "expected a list")]
        entries[kind] = [(f"/{key}/{i}", item) for i, item in enumerate(items)]
    bundle, issues = _build(entries, pointers=True)
    if bundle is None:
        return None, issues

    combined = layer(bundle, base)
    lists = {"swell": combined.swells, "break": combined.breaks, "principle": combined.principles}
    own = {"swell": bundle.swells, "break": bundle.breaks, "principle": bundle.principles}

    def locate(kind: str, i: int) -> str:
        if i < len(own[kind]):
            return f"/{FOLDERS[kind]}/{i}"
        return f"builtin:{lists[kind][i].id}"

    issues = semantic_issues(combined, locate, require_swell=require_swell)
    warnings = [w for w in warnings_for(combined, locate) if not w.where.startswith("builtin:")]
    return (combined if not issues else None), issues + warnings
