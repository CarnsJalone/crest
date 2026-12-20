"""Load + validate a flow file. Every problem is reported with a JSON pointer, all at once."""

import hashlib
import json
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from enum import StrEnum
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from crest.flow.model import Action, FlowFile, Group, Ref, Trigger

MAX_DEPTH = 4  # trigger = level 1; deeper trees get hard to use mid-craving
_PLACEHOLDER = re.compile(r"\{([^{}]*)\}")
ALLOWED_PLACEHOLDERS = frozenset({"name"})


class Severity(StrEnum):
    ERROR = "error"
    WARNING = "warning"


@dataclass(frozen=True)
class FlowIssue:
    pointer: str  # RFC 6901, e.g. "/nodes/0/children/2/ref"
    message: str
    severity: Severity = Severity.ERROR

    def __str__(self) -> str:
        return f"{self.severity}: {self.pointer or '/'}: {self.message}"


@dataclass
class LoadedFlow:
    flow: FlowFile
    sha256: str
    warnings: list[FlowIssue] = field(default_factory=list)


class FlowValidationError(Exception):
    def __init__(self, issues: list[FlowIssue]):
        self.issues = issues
        super().__init__("\n".join(str(i) for i in issues))


def _pointer(loc: tuple[int | str, ...]) -> str:
    parts: list[str] = []
    for p in loc:
        # Pydantic inserts union tags ("action", "group", "ref") and function names into locs.
        if isinstance(p, str) and p in {"action", "group", "ref"} and parts and parts[-1].isdigit():
            continue
        parts.append(str(p).replace("~", "~0").replace("/", "~1"))
    return "/" + "/".join(parts) if parts else ""


def _structural_issues(err: ValidationError) -> list[FlowIssue]:
    return [FlowIssue(_pointer(e["loc"]), e["msg"]) for e in err.errors()]


# ---- semantic checks -------------------------------------------------------------------------

Composite = Trigger | Group


def _walk(items: list[Any], base: str) -> Iterator[tuple[str, Action | Group | Ref | Trigger]]:
    for i, item in enumerate(items):
        ptr = f"{base}/{i}"
        yield ptr, item
        if isinstance(item, Trigger | Group):
            yield from _walk(item.children, f"{ptr}/children")


def semantic_issues(flow: FlowFile) -> list[FlowIssue]:
    issues: list[FlowIssue] = []
    defined: dict[str, tuple[str, Action | Group | Trigger]] = {}

    def define(ptr: str, node: Action | Group | Trigger) -> None:
        if node.id in defined:
            issues.append(
                FlowIssue(f"{ptr}/id", f"duplicate id {node.id!r} (first at {defined[node.id][0]})")
            )
        else:
            defined[node.id] = (ptr, node)

    refs: list[tuple[str, str]] = []
    for ptr, item in _walk(flow.nodes, "/nodes"):
        if isinstance(item, Ref):
            refs.append((ptr, item.ref))
        else:
            define(ptr, item)
    for ptr, item in _walk(flow.shared_actions, "/shared_actions"):
        if isinstance(item, Action):
            define(ptr, item)

    # Refs must resolve, and only to actions/groups (a trigger is a top-level entry, not a step).
    used_refs: set[str] = set()
    for ptr, target in refs:
        hit = defined.get(target)
        if hit is None:
            issues.append(FlowIssue(f"{ptr}/ref", f"ref {target!r} does not match any node id"))
        elif isinstance(hit[1], Trigger):
            issues.append(FlowIssue(f"{ptr}/ref", f"ref {target!r} points at a trigger"))
        else:
            used_refs.add(target)

    # Rules: unique ids; gates must name a known rule.
    rule_ids: dict[str, int] = {}
    for i, rule in enumerate(flow.rules):
        if rule.id in rule_ids:
            issues.append(FlowIssue(f"/rules/{i}/id", f"duplicate rule id {rule.id!r}"))
        rule_ids.setdefault(rule.id, i)
    for ptr, item in _walk(flow.nodes, "/nodes"):
        if isinstance(item, Trigger | Group) and item.gate and item.gate.rule not in rule_ids:
            issues.append(FlowIssue(f"{ptr}/gate/rule", f"unknown rule {item.gate.rule!r}"))

    seen_reasons: set[str] = set()
    for i, reason in enumerate(flow.reasons):
        if reason.id in seen_reasons:
            issues.append(FlowIssue(f"/reasons/{i}/id", f"duplicate reason id {reason.id!r}"))
        seen_reasons.add(reason.id)

    for i, greeting in enumerate(flow.greetings):
        bad = set(_PLACEHOLDER.findall(greeting)) - ALLOWED_PLACEHOLDERS
        if bad:
            issues.append(
                FlowIssue(f"/greetings/{i}", f"unknown placeholder(s) {sorted(bad)}; only {{name}}")
            )

    issues.extend(_cycle_and_depth_issues(flow, {k: v[1] for k, v in defined.items()}))

    for i, action in enumerate(flow.shared_actions):
        if action.id not in used_refs:
            issues.append(
                FlowIssue(
                    f"/shared_actions/{i}", f"{action.id!r} is never referenced", Severity.WARNING
                )
            )
    return issues


def _cycle_and_depth_issues(
    flow: FlowFile, nodes: dict[str, Action | Group | Trigger]
) -> list[FlowIssue]:
    """Expand refs and walk from every trigger: detect ref cycles and enforce MAX_DEPTH."""
    issues: list[FlowIssue] = []
    reported: set[str] = set()

    def visit(node: Action | Group | Trigger, depth: int, path: tuple[str, ...], ptr: str) -> None:
        if depth > MAX_DEPTH and ptr not in reported:
            reported.add(ptr)
            issues.append(
                FlowIssue(ptr, f"nesting is {depth} levels deep; the limit is {MAX_DEPTH}")
            )
            return
        if not isinstance(node, Trigger | Group):
            return
        for i, child in enumerate(node.children):
            child_ptr = f"{ptr}/children/{i}"
            target = nodes.get(child.ref) if isinstance(child, Ref) else child
            if target is None or isinstance(target, Trigger):
                continue  # already reported as a bad ref
            if target.id in path:
                key = f"cycle:{child_ptr}"
                if key not in reported:
                    reported.add(key)
                    chain = " -> ".join([*path, target.id])
                    issues.append(FlowIssue(child_ptr, f"reference cycle: {chain}"))
                continue
            visit(target, depth + 1, (*path, target.id), child_ptr)

    for i, trig in enumerate(flow.nodes):
        visit(trig, 1, (trig.id,), f"/nodes/{i}")
    return issues


# ---- entry points ----------------------------------------------------------------------------


def validate_bytes(raw: bytes) -> LoadedFlow:
    """Parse + validate. Raises FlowValidationError listing every error found."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as e:
        raise FlowValidationError(
            [FlowIssue("", f"invalid JSON at line {e.lineno} column {e.colno}: {e.msg}")]
        ) from e
    try:
        flow = FlowFile.model_validate(data)
    except ValidationError as e:
        raise FlowValidationError(_structural_issues(e)) from e

    issues = semantic_issues(flow)
    errors = [i for i in issues if i.severity is Severity.ERROR]
    if errors:
        raise FlowValidationError(errors)
    return LoadedFlow(
        flow=flow,
        sha256=hashlib.sha256(raw).hexdigest(),
        warnings=[i for i in issues if i.severity is Severity.WARNING],
    )


def validate_file(path: Path) -> LoadedFlow:
    try:
        raw = path.read_bytes()
    except OSError as e:
        raise FlowValidationError([FlowIssue("", f"cannot read {path}: {e.strerror}")]) from e
    return validate_bytes(raw)
