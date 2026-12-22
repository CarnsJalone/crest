"""Read a config directory into raw documents. No semantic checks here (see validator.py)."""

import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import yaml

KINDS = ("swell", "break", "principle")
FOLDERS = {"swell": "swells", "break": "breaks", "principle": "principles"}
FILENAME = re.compile(r"^(?:(\d+)\.)?([a-z0-9][a-z0-9-]*)\.(swell|break|principle)\.yaml$")


def holds_config(path: Path) -> bool:
    """A config dir has a `crest.yaml`, or at least one of the item folders."""
    return (path / "crest.yaml").is_file() or any(
        (path / folder).is_dir() for folder in FOLDERS.values()
    )


class _UniqueKeyLoader(yaml.SafeLoader):
    """PyYAML silently keeps the last of two equal keys; for config that hides typos."""

    def construct_mapping(self, node: yaml.MappingNode, deep: bool = False) -> dict[Any, Any]:
        seen: set[Any] = set()
        for key_node, _ in node.value:
            key = self.construct_object(key_node, deep=True)
            if key in seen:
                raise yaml.constructor.ConstructorError(
                    None, None, f"duplicate key {key!r}", key_node.start_mark
                )
            seen.add(key)
        return super().construct_mapping(node, deep)


@dataclass(frozen=True)
class RawDoc:
    kind: str  # crest | swell | break | principle
    path: str  # relative to the config dir, for messages
    order: tuple[int, str]  # numeric prefix (none sorts last), then name
    stem: str  # filename id part, compared to the id inside the file
    data: Any


@dataclass(frozen=True)
class LoadProblem:
    path: str
    message: str


def parse_yaml(text: str) -> Any:
    return yaml.load(text, Loader=_UniqueKeyLoader)


def load_dir(root: Path, *, require_crest: bool = True) -> tuple[list[RawDoc], list[LoadProblem]]:
    docs: list[RawDoc] = []
    problems: list[LoadProblem] = []

    def read(path: Path, rel: str) -> tuple[bool, Any]:
        """(ok, data). An empty file is ok with data None: the validator reports it."""
        try:
            return True, parse_yaml(path.read_text(encoding="utf-8"))
        except yaml.YAMLError as e:
            mark = getattr(e, "problem_mark", None)
            where = f" (line {mark.line + 1})" if mark else ""
            reason = getattr(e, "problem", None) or "invalid YAML"
            problems.append(LoadProblem(rel, f"{reason}{where}"))
        except (OSError, UnicodeDecodeError) as e:
            problems.append(LoadProblem(rel, f"cannot read file: {e.__class__.__name__}"))
        return False, None

    top = root / "crest.yaml"
    if top.is_file():
        ok, data = read(top, "crest.yaml")
        if ok:
            docs.append(RawDoc("crest", "crest.yaml", (0, "crest"), "crest", data))
    elif require_crest:
        problems.append(LoadProblem("crest.yaml", "missing"))

    for kind in KINDS:
        folder = root / FOLDERS[kind]
        if not folder.is_dir():
            continue  # a missing folder just means no items; the validator reports what's needed
        for path in sorted(folder.iterdir()):
            rel = f"{FOLDERS[kind]}/{path.name}"
            if path.name.startswith("."):
                continue
            match = FILENAME.match(path.name) if path.is_file() else None
            if not match or match.group(3) != kind:
                problems.append(LoadProblem(rel, f"expected [N.]name.{kind}.yaml"))
                continue
            ok, data = read(path, rel)
            if not ok:
                continue
            prefix = int(match.group(1)) if match.group(1) is not None else 10**9
            docs.append(RawDoc(kind, rel, (prefix, match.group(2)), match.group(2), data))
    return docs, problems
