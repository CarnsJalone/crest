#!/usr/bin/env python3
"""Fail if anything staged for commit leaks personal data.

The forbidden terms are read at run time from files that are never committed:
  - src/api/config/**           your personal config (every .yaml/.yml/.json file in it): the
                              profile name, timezone and its city; names of people and places
                              (capitalised words that never appear in lowercase); every value
                              (>= 12 chars); and every 4-word run, to catch verbatim and lightly
                              trimmed copies, also when wrapped across lines
  - src/api/config/denylist.txt   optional, one term per line (e.g. the habit, the hostname, the
                              username); case-insensitive; '#' starts a comment
So this script itself contains nothing personal.

Names of 4+ letters also match inside identifiers (near_name, nearName). Generic wording that
your config happens to use (e.g. a 4-word run of a plain action) counts as personal too: reword it.

It also fails if a personal file is staged, or if a staged file has unstaged edits (then the
commit would not contain what you checked in the working tree), and it warns if your git
user.name/user.email contains personal text, because commit metadata is published as well.

Usage (from anywhere in the repo): python3 scripts/privacy_check.py [--all]
  --all  check every file in the index, not only those the next commit changes
Exit 0 = clean, 1 = leak or problem found.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "src/api/config"
DENYLIST = ROOT / "src/api/config/denylist.txt"
FORBIDDEN_PATH = re.compile(
    r"^src/api/config/|^src/config/|^config/|(^|/)data/|(^|/)\.env$|\.db(-wal|-shm)?$"
)
WORD = re.compile(r"[^\W_]+")  # letters/digits only: apostrophes and _ split, so "name's" matches
# Generic words that personal lines may capitalise but that reveal nothing (the HALT checklist).
ALLOW = {"halt", "tired", "hungry", "lonely", "angry", "anxious"}
# Common words that start a clause after a comma, dash or slash; never treated as names.
COMMON = set(
    """a about after again all also always am an and any are as at be because been before being
    but by can could did do does doing done during each even every few first for from get go going
    had has have having he her here him his how i if in into is it its just keep know last let like
    make many may me more most much must my never next no not now of off on once one only or other
    our out over put remember right same say see she should since so some still stop take tell than
    that the their them then there these they think this those through to today try until up us
    use very want was way we well were what when where which while who why will with without would
    write yes yet you your sit stand walk call text read look breathe go""".split()  # noqa: SIM905
)


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout


def norm(text: str) -> str:
    return text.lower().replace("\u2019", "'")


def shingles(text: str, n: int = 4) -> set[str]:
    w = WORD.findall(text.lower())
    return {" ".join(w[i : i + n]) for i in range(len(w) - n + 1)}


# Structural values (ids, icon names, enums) are not personal wording; skipping them avoids false
# positives such as a common icon name. Titles, details, text, labels, greetings, counters are kept.
SKIP_KEYS = {"$schema", "id", "ref", "icon", "kind", "prompts", "rule", "timezone"}


def strings(obj: object) -> list[str]:
    if isinstance(obj, dict):
        return [s for k, v in obj.items() if k not in SKIP_KEYS for s in strings(v)]
    if isinstance(obj, list):
        return [s for v in obj for s in strings(v)]
    return [obj] if isinstance(obj, str) else []


def name_like(s: str) -> set[str]:
    """Capitalised words mid-sentence (likely names/places), e.g. a person named in a line."""
    out: set[str] = set()
    for sentence in re.split(r"[.!?:;\n\"(]+", s):
        words = re.split(r"[\s/]+", sentence.replace("\u2019", "'").strip())
        for w in words[1:]:
            w = re.sub(r"'s$", "", w.strip(",'()-*_"))
            name = len(w) >= 3 and w[0].isupper() and not w.isupper() and w.isalpha()
            if name and w.lower() not in ALLOW | COMMON:
                out.add(w.lower())
    return out


YAML_VALUE = re.compile(r"^\s*(?:-\s+)*(?:[A-Za-z0-9_$-]+:\s*)?(.*?)\s*$")


def personal_strings() -> tuple[list[str], dict[str, str]]:
    """Every value in the personal config (YAML read as plain text: no dependencies needed)."""
    out: list[str] = []
    profile: dict[str, str] = {}
    files = sorted(CONFIG.rglob("*")) if CONFIG.exists() else []
    for path in (p for p in files if p.suffix == ".json" and p.is_file()):
        doc = json.loads(path.read_text())
        out += [s for s in strings(doc) if not s.startswith(("./", "../"))]
        if isinstance(doc, dict) and isinstance(doc.get("profile"), dict):
            profile |= {k: str(v) for k, v in doc["profile"].items()}
    for path in (p for p in files if p.suffix in {".yaml", ".yml"} and p.is_file()):
        text = path.read_text()
        for line in text.splitlines():
            if line.lstrip().startswith("#"):
                continue
            value = YAML_VALUE.match(line)
            s = value.group(1).strip("\"' ") if value else ""
            if s and s not in {"|", ">", "-"}:
                out.append(s)
        if path.name == "crest.yaml":
            for key in ("name", "timezone"):
                m = re.search(rf"^\s+{key}:\s*(.+?)\s*$", text, re.M)
                if m:
                    profile[key] = m.group(1).strip("\"' ")
    return out, profile


def main() -> int:
    problems: list[str] = []
    terms: set[str] = set()
    grams: set[str] = set()
    names: set[str] = set()

    personal, profile = personal_strings()
    if personal:
        terms |= {str(v).lower() for v in profile.values() if v}
        tz = str(profile.get("timezone", ""))
        if "/" in tz:  # the city alone also reveals location
            terms.add(tz.rsplit("/", 1)[1].replace("_", " ").lower())
        for s in personal:
            if len(s) >= 12:
                terms.add(s.lower())
            grams |= shingles(s)
            names |= name_like(s)
        # A real name is always capitalised; a common word ("Then") also appears in lowercase.
        lower_words = {w for s in personal for w in re.findall(r"\b[a-z]\w*", s)}
        names -= lower_words
        terms |= names
        city = tz.rsplit("/", 1)[1].replace("_", " ").lower() if "/" in tz else ""
        names |= {n for n in (str(profile.get("name", "")).lower(), city) if n}
    else:
        print(f"WARNING: no personal config under {CONFIG.relative_to(ROOT)}; only the denylist is used")
    if DENYLIST.exists():
        for line in DENYLIST.read_text().splitlines():
            line = line.split("#", 1)[0].strip().lower()
            if line:
                terms.add(line)
                if " " not in line:
                    names.add(line)
    else:
        print(
            f"WARNING: {DENYLIST.relative_to(ROOT)} not found. Words the config does not contain"
            " (the habit, hostname, username, other names) are NOT checked. Create it."
        )

    # Default: what the next commit changes. --all: every file in the index (a full audit).
    listing = (
        ("ls-files",)
        if "--all" in sys.argv
        else ("diff", "--cached", "--name-only", "--diff-filter=ACMR")
    )
    staged = [p for p in git(*listing).splitlines() if p]
    unstaged = set(git("diff", "--name-only").splitlines())

    for path in staged:
        if FORBIDDEN_PATH.search(path):
            problems.append(f"{path}: personal/local file is staged")
            continue
        if path in unstaged:
            problems.append(f"{path}: has unstaged edits; re-run git add so the commit matches")
        try:
            content = git("show", f":{path}")
        except (subprocess.CalledProcessError, UnicodeDecodeError):
            continue  # binary or unreadable
        # Match on normalised words so hits that wrap across lines still count; remember each
        # word's line so a hit is reported where it starts.
        words: list[str] = []
        line_of: list[int] = []
        for no, ln in enumerate(norm(content).splitlines(), 1):
            for w in WORD.findall(ln):
                words.append(w)
                line_of.append(no)
        flat = " ".join(words)
        raw = norm(content)
        found: dict[str, int] = {}
        for term in terms | (shingles(content) & grams):
            key = " ".join(WORD.findall(norm(term)))
            m = re.search(rf"(?<!\S){re.escape(key)}(?!\S)", flat) if key else None
            if m:
                found[term] = line_of[flat[: m.start()].count(" ")] if words else 0
            elif term in names and len(term) >= 4 and (i := raw.find(term)) >= 0:
                found[term] = raw.count("\n", 0, i) + 1  # inside an identifier
        # Drop 4-word runs already covered by a longer hit, to keep the output readable.
        for h in sorted(found, key=len, reverse=True):
            if h in found and any(h != o and h in " ".join(WORD.findall(o)) for o in found):
                del found[h]
        for h, line_no in sorted(found.items(), key=lambda kv: kv[1]):
            problems.append(f"{path}:{line_no}: matches personal text {h!r}")

    # The commit's author/committer identity is published too.
    identity = " ".join(
        subprocess.run(["git", "config", k], cwd=ROOT, capture_output=True, text=True).stdout
        for k in ("user.name", "user.email")
    ).lower()
    id_words = " ".join(WORD.findall(identity))
    leaked = [n for n in names if len(n) >= 3 and n in identity] + [
        t for t in terms if re.search(rf"(?<!\S){re.escape(t)}(?!\S)", id_words)
    ]
    if leaked:
        print(f"WARNING: git user.name/email contains personal text ({len(leaked)} term(s)).")

    for p in dict.fromkeys(problems):
        print(p)
    if problems:
        print("\nprivacy check FAILED: nothing above may be committed")
        return 1
    print(f"privacy check passed ({len(staged)} staged files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
