#!/usr/bin/env python3
"""Fail if anything staged for commit leaks personal data.

The forbidden terms are read at run time from files that are never committed:
  - src/config/flow.json      profile name and timezone, every line (>= 12 chars), and every
                              4-word run of words, to catch verbatim and lightly trimmed copies
  - src/config/denylist.txt   optional, one term per line (e.g. the habit, the hostname, the
                              username); case-insensitive; '#' starts a comment
So this script itself contains nothing personal.

It also fails if a personal file is staged, or if a staged file has unstaged edits (then the
commit would not contain what you checked in the working tree).

Usage (from anywhere in the repo): python3 scripts/privacy_check.py
Exit 0 = clean, 1 = leak or problem found.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FLOW = ROOT / "src/config/flow.json"
DENYLIST = ROOT / "src/config/denylist.txt"
FORBIDDEN_PATH = re.compile(r"(^|/)(config/|data/)|(^|/)\.env$|\.db(-wal|-shm)?$|(^|/)flow\.json$")
WORD = re.compile(r"[\w']+")
# Generic words that personal lines may capitalise but that reveal nothing (the HALT checklist).
ALLOW = {"halt", "tired", "hungry", "lonely", "angry", "anxious"}


def git(*args: str) -> str:
    return subprocess.run(
        ["git", *args], cwd=ROOT, check=True, capture_output=True, text=True
    ).stdout


def shingles(text: str, n: int = 4) -> set[str]:
    w = WORD.findall(text.lower())
    return {" ".join(w[i : i + n]) for i in range(len(w) - n + 1)}


def strings(obj: object) -> list[str]:
    if isinstance(obj, dict):
        return [s for v in obj.values() for s in strings(v)]
    if isinstance(obj, list):
        return [s for v in obj for s in strings(v)]
    return [obj] if isinstance(obj, str) else []


def name_like(s: str) -> set[str]:
    """Capitalised words mid-sentence (likely names/places), e.g. a person named in a line."""
    out: set[str] = set()
    for sentence in re.split(r"[.!?:;\n\"(]+", s):
        words = sentence.split()
        for w in words[1:]:
            w = w.strip(",'()/-")
            name = len(w) >= 3 and w[0].isupper() and not w.isupper() and w.isalpha()
            if name and w.lower() not in ALLOW:
                out.add(w.lower())
    return out


def main() -> int:
    problems: list[str] = []
    terms: set[str] = set()
    grams: set[str] = set()

    if FLOW.exists():
        flow = json.loads(FLOW.read_text())
        profile = flow.get("profile", {})
        terms |= {str(v).lower() for v in profile.values() if v}
        tz = str(profile.get("timezone", ""))
        if "/" in tz:  # the city alone also reveals location
            terms.add(tz.rsplit("/", 1)[1].replace("_", " ").lower())
        for s in strings(flow):
            if s.startswith(("./", "../")):  # the $schema path is shared on purpose
                continue
            if len(s) >= 12:
                terms.add(s.lower())
            grams |= shingles(s)
            terms |= name_like(s)
    else:
        print(f"WARNING: {FLOW.relative_to(ROOT)} not found; only the denylist is checked")
    if DENYLIST.exists():
        for line in DENYLIST.read_text().splitlines():
            line = line.split("#", 1)[0].strip().lower()
            if line:
                terms.add(line)
    else:
        print(
            f"WARNING: {DENYLIST.relative_to(ROOT)} not found. Words the flow does not contain"
            " (the habit, hostname, username, other names) are NOT checked. Create it."
        )

    staged = [
        p for p in git("diff", "--cached", "--name-only", "--diff-filter=ACMR").splitlines() if p
    ]
    unstaged = set(git("diff", "--name-only").splitlines())

    for path in staged:
        if FORBIDDEN_PATH.search(path) and path != "src/examples/flow.example.json":
            problems.append(f"{path}: personal/local file is staged")
            continue
        if path in unstaged:
            problems.append(f"{path}: has unstaged edits; re-run git add so the commit matches")
        try:
            content = git("show", f":{path}")
        except (subprocess.CalledProcessError, UnicodeDecodeError):
            continue  # binary or unreadable
        # Match on whitespace/punctuation-normalised text so hits that wrap across lines count.
        flat = " ".join(WORD.findall(content.lower()))
        hits = {
            t
            for t in terms
            if re.search(rf"(?<![\w']){re.escape(' '.join(WORD.findall(t)))}(?![\w'])", flat)
            and WORD.findall(t)
        }
        hits |= shingles(content) & grams
        lines = content.lower().splitlines()
        for h in sorted(hits):
            first = WORD.findall(h)[0]
            line_no = next((i for i, ln in enumerate(lines, 1) if first in WORD.findall(ln)), 0)
            where = f"{path}:{line_no}" if line_no else path
            problems.append(f"{where}: matches personal text {h!r}")

    for p in dict.fromkeys(problems):
        print(p)
    if problems:
        print("\nprivacy check FAILED: nothing above may be committed")
        return 1
    print(f"privacy check passed ({len(staged)} staged files)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
