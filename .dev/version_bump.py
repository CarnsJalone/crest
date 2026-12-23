#!/usr/bin/env python3
"""Bump the app's version everywhere, and optionally release it.

The version lives in src/version.json. This writes the next one there and into every package
file that repeats it (the API's pyproject.toml, uv.lock, app and OpenAPI spec; the client's
package.json and package-lock.json).

  python .dev/version_bump.py --patch          # 0.1.1 -> 0.1.2, edits the files only
  python .dev/version_bump.py --minor          # 0.1.1 -> 0.2.0
  python .dev/version_bump.py --major          # 0.1.1 -> 1.0.0
  python .dev/version_bump.py --patch --push   # also commit, tag v0.1.2 and push: a release

--push needs a clean `main` that matches origin. The pushed tag starts
.github/workflows/release.yml, which runs CI, publishes the image and cuts the GitHub Release.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VERSION_FILE = "src/version.json"
BRANCH = "main"
OLD = r'[^"\n]+'

# file -> patterns; group 1 is what precedes the version. Each must match exactly once.
TARGETS: dict[str, tuple[str, ...]] = {
    VERSION_FILE: (r'("version": ")',),
    "src/api/pyproject.toml": (r'(?m)(^\[project\]\nname = "crest"\nversion = ")',),
    "src/api/uv.lock": (r'(?m)(^name = "crest"\nversion = ")',),
    "src/api/crest/main.py": (r'(\bversion=")',),
    "src/client/openapi.json": (r'("info": \{[^}]*?"version": ")',),
    "src/client/package.json": (r'(?m)(^  "version": ")',),
    "src/client/package-lock.json": (
        r'(?m)(^  "version": ")',
        r'("": \{\s*"name": "crest-client",\s*"version": ")',
    ),
}


class BumpError(Exception):
    pass


def current_version(root: Path) -> str:
    return json.loads((root / VERSION_FILE).read_text(encoding="utf-8"))["version"]


def next_version(version: str, part: str) -> str:
    match = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", version)
    if not match:
        raise BumpError(f"{VERSION_FILE}: {version!r} is not X.Y.Z")
    major, minor, patch = map(int, match.groups())
    if part == "major":
        return f"{major + 1}.0.0"
    if part == "minor":
        return f"{major}.{minor + 1}.0"
    return f"{major}.{minor}.{patch + 1}"


def write_version(root: Path, version: str) -> None:
    """Rewrite every target, or none: all are matched before any is written."""
    updated: dict[Path, bytes] = {}
    for name, patterns in TARGETS.items():
        path = root / name
        # Bytes, so line endings survive on every OS.
        text = path.read_bytes().decode("utf-8").replace("\r\n", "\n")
        crlf = b"\r\n" in path.read_bytes()
        for pattern in patterns:
            text, count = re.subn(pattern + OLD + '"', rf'\g<1>{version}"', text)
            if count != 1:
                raise BumpError(f"{name}: expected one version for {pattern!r}, found {count}")
        updated[path] = (text.replace("\n", "\r\n") if crlf else text).encode("utf-8")
    for path, data in updated.items():
        path.write_bytes(data)


def git(root: Path, *args: str) -> str:
    done = subprocess.run(["git", *args], cwd=root, capture_output=True, text=True)
    if done.returncode != 0:
        raise BumpError(f"git {' '.join(args)} failed:\n{done.stderr.strip()}")
    return done.stdout.strip()


def check_releasable(root: Path, tag: str) -> None:
    branch = git(root, "rev-parse", "--abbrev-ref", "HEAD")
    if branch != BRANCH:
        raise BumpError(f"releases are made from {BRANCH}; you are on {branch}")
    if git(root, "status", "--porcelain"):
        raise BumpError("the working tree is not clean; commit or stash first")
    git(root, "fetch", "--tags", "origin", BRANCH)
    if git(root, "rev-parse", "HEAD") != git(root, "rev-parse", f"origin/{BRANCH}"):
        raise BumpError(f"{BRANCH} differs from origin/{BRANCH}; pull or push first")
    if git(root, "tag", "--list", tag):
        raise BumpError(f"tag {tag} already exists")


def release(root: Path, version: str) -> None:
    """Commit, tag and push together; on any failure, leave the repository as it was."""
    tag = f"v{version}"
    check_releasable(root, tag)
    start = git(root, "rev-parse", "HEAD")
    try:
        write_version(root, version)
        git(root, "add", "--", *TARGETS)
        check = subprocess.run([sys.executable, str(root / "scripts" / "privacy_check.py")])
        if check.returncode != 0:
            raise BumpError("the privacy check failed")
        git(root, "commit", "-m", f"chore: Release {tag}")
        git(root, "tag", "-a", tag, "-m", tag)
        git(root, "push", "--atomic", "origin", BRANCH, f"refs/tags/{tag}")
    except BaseException:
        if git(root, "tag", "--list", tag):
            git(root, "tag", "-d", tag)
        git(root, "reset", "--hard", start)  # safe: the tree was clean
        raise


def main(argv: list[str] | None = None, root: Path = ROOT) -> int:
    parser = argparse.ArgumentParser(description="Bump the app's version everywhere.")
    which = parser.add_mutually_exclusive_group(required=True)
    for part in ("major", "minor", "patch"):
        which.add_argument(f"--{part}", dest="part", action="store_const", const=part)
    parser.add_argument("--push", action="store_true", help="commit, tag and push: a release")
    args = parser.parse_args(argv)

    try:
        old = current_version(root)
        new = next_version(old, args.part)
        if args.push:
            release(root, new)
            print(f"{old} -> {new}: pushed v{new}. GitHub Actions now builds the release.")
        else:
            write_version(root, new)
            print(f"{old} -> {new}: files updated, nothing committed.")
    except BumpError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
