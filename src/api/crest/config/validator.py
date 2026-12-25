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
from crest.config.model import KINDS, Break, CrestFile, Principle, Ref, Swell
from crest.models.enums.break_type import BreakType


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
    # Links made in the app between two locked items, as `("swell:<id>", "break:<id>")` or
    # `("break:<id>", "principle:<id>")`, in creation order. They only add to the effective links.
    links: list[tuple[str, str]] = []

    def canonical_sha256(self) -> str:
        dump = self.model_dump(mode="json")
        if not self.links:  # keeps the hash of a config without app links as it was
            dump.pop("links")
        blob = json.dumps(dump, sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(blob.encode()).hexdigest()


@dataclass(frozen=True)
class ItemSet:
    """Items without a `crest.yaml`: the built-ins that sit under every config."""

    swells: list[Swell]
    breaks: list[Break]
    principles: list[Principle]


# Stands in for crest.yaml when a directory holds only items (the built-ins).
PLACEHOLDER_CREST = CrestFile(greetings=["builtin"])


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


def joined(bundle: ConfigBundle) -> ConfigBundle:
    """The bundle with every link folded into its owning side.

    A swell's `breaks` become its own, in its order, then the breaks that name it in their
    `swells` (display order). A break's `principles` likewise take the principles that name it in
    their `breaks`. Duplicates are dropped, keeping the first. The `swells`/`breaks` fields on the
    joining items are left as authored; everything downstream reads only the folded side.
    """
    by_swell: dict[str, list[str]] = {}
    for b in bundle.breaks:
        for r in b.swells:
            by_swell.setdefault(r.id, []).append(b.id)
    by_break: dict[str, list[str]] = {}
    for p in bundle.principles:
        for r in p.breaks:
            by_break.setdefault(r.id, []).append(p.id)

    app_breaks: dict[str, list[str]] = {}
    app_principles: dict[str, list[str]] = {}
    for src, dst in bundle.links:  # made in the app: after the joiners, in creation order
        (kind, _, owner), (_, _, target) = src.partition(":"), dst.partition(":")
        (app_breaks if kind == "swell" else app_principles).setdefault(owner, []).append(target)

    def fold(own: list[Ref], extra: list[str], app: list[str]) -> list[Ref]:
        ids = list(dict.fromkeys([*(r.id for r in own), *extra, *app]))
        return [Ref(id=i) for i in ids]

    return ConfigBundle(
        crest=bundle.crest,
        swells=[
            s.model_copy(
                update={"breaks": fold(s.breaks, by_swell.get(s.id, []), app_breaks.get(s.id, []))}
            )
            for s in bundle.swells
        ],
        breaks=[
            b.model_copy(
                update={
                    "principles": fold(
                        b.principles, by_break.get(b.id, []), app_principles.get(b.id, [])
                    )
                }
            )
            for b in bundle.breaks
        ],
        principles=bundle.principles,
        links=bundle.links,
    )


@dataclass
class LoadedConfig:
    bundle: ConfigBundle
    sha256: str
    warnings: list[ConfigIssue] = field(default_factory=list)
    has_crest: bool = True  # False when the directory held no crest.yaml (a placeholder stands in)
    paths: dict[tuple[str, str], str] = field(default_factory=dict)  # (kind, id) -> file path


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
        target = {"breaks": "break", "principles": "principle", "swells": "swell"}[listing]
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

    swell_ids = {s.id for s in bundle.swells}
    break_ids = {b.id for b in bundle.breaks}
    principle_ids = {p.id for p in bundle.principles}
    for i, s in enumerate(bundle.swells):
        check_refs("swell", i, "breaks", s.breaks, break_ids)
    for i, b in enumerate(bundle.breaks):
        check_refs("break", i, "principles", b.principles, principle_ids)
        check_refs("break", i, "swells", b.swells, swell_ids)
    for i, p in enumerate(bundle.principles):
        check_refs("principle", i, "breaks", p.breaks, break_ids)
    if not issues:
        for i, s in enumerate(joined(bundle).swells):
            if not s.breaks:
                msg = (
                    "needs at least one break: list one in breaks, "
                    "or name this swell in a break's swells"
                )
                issues.append(ConfigIssue(locate("swell", i), msg))
    return issues


def warnings_for(authored: ConfigBundle, locate: Locate) -> list[ConfigIssue]:
    """Warnings for an authored bundle (links are joined here, so joiners count as use)."""
    out: list[ConfigIssue] = []
    if authored.crest.profile is not None:
        out.append(
            ConfigIssue(
                "crest.yaml",
                "`profile` is deprecated: each account now has its own name and timezone "
                "(the Account page). It only sets the defaults for new accounts.",
                Severity.WARNING,
            )
        )
    bundle = joined(authored)
    used_breaks = {r.id for s in bundle.swells for r in s.breaks}
    used_principles = {r.id for b in bundle.breaks for r in b.principles}
    own_breaks = {s.id: {r.id for r in s.breaks} for s in authored.swells}
    own_principles = {b.id: {r.id for r in b.principles} for b in authored.breaks}
    scope = {p.id: p.scope for p in bundle.principles}
    for i, b in enumerate(authored.breaks):
        # A contact break is offered to each person by the Support page, not by swells.
        if b.id not in used_breaks and b.type is not BreakType.TRUSTED_CONTACT:
            out.append(ConfigIssue(locate("break", i), "never used by any swell", Severity.WARNING))
        for j, r in enumerate(b.swells):
            if b.id in own_breaks.get(r.id, set()):
                msg = f"/swells/{j}/id: swell {r.id!r} already lists this break"
                out.append(ConfigIssue(locate("break", i), msg, Severity.WARNING))
        for j, r in enumerate(b.principles):
            if scope.get(r.id) == "global":
                msg = f"/principles/{j}/id: {r.id!r} is global, so it already shows everywhere"
                out.append(ConfigIssue(locate("break", i), msg, Severity.WARNING))
    for i, p in enumerate(authored.principles):
        for j, r in enumerate(p.breaks):
            if p.id in own_principles.get(r.id, set()):
                msg = f"/breaks/{j}/id: break {r.id!r} already lists this principle"
                out.append(ConfigIssue(locate("principle", i), msg, Severity.WARNING))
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
    root: Path,
    base: ItemSet | None = None,
    *,
    require_crest: bool = True,
    require_swell: bool | None = None,
) -> LoadedConfig:
    """Validate a config directory. `base` (the built-ins) lets its items reference those too.

    The returned bundle holds only what the directory defines (as authored, links not joined);
    layering happens in `effective`. `require_swell` follows `require_crest` unless given: a
    directory that is only part of the config (breaks alone) is checked on the merged config.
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
    issues.extend(
        semantic_issues(
            combined,
            locate,
            require_swell=require_crest if require_swell is None else require_swell,
        )
    )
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
    has_crest = any(d.kind == "crest" for d in docs)
    where = {
        (kind, item.id): locate(kind, i)
        for kind, items in (
            ("swell", bundle.swells),
            ("break", bundle.breaks),
            ("principle", bundle.principles),
        )
        for i, item in enumerate(items)
    }
    return LoadedConfig(bundle, bundle.canonical_sha256(), warnings, has_crest, where)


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
