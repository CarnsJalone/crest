"""Fail if the built web app is too heavy for a phone.

First load (110 KB gzipped CSS+JS): what index.html pulls in up front: its scripts, stylesheets,
modulepreloads and any inline <style>. Lazy route chunks (reports, Chart.js, the dev gallery) are
not on the path.

Each game (16 KB gzipped): its own chunk (`<id>.game-<hash>.js`) plus the chunks it imports
statically that are not already in the first load. No game may be part of the first load.
"""

import gzip
import re
import sys
from pathlib import Path

BUDGET = 110 * 1024
GAME_BUDGET = 16 * 1024
ROOT = Path(__file__).resolve().parent.parent
SPA = ROOT / "crest/spa"
GAME_IDS_FILE = ROOT / "crest/models/enums/game_id.py"
ASSET = re.compile(r"""<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+\.(?:css|js))["']""")
INLINE_STYLE = re.compile(r"<style[^>]*>(.*?)</style>", re.S)
# A static import in minified output: `from"./x.js"` or `import"./x.js"`.
# (A dynamic one is `import("`, which this does not match.)
STATIC_IMPORT = re.compile(r"""(?:\bfrom|\bimport)\s*["'](\./[^"']+\.js)["']""")


def initial_assets(index_html: str) -> list[str]:
    return list(dict.fromkeys(a for a in ASSET.findall(index_html) if not a.startswith("http")))


def measure(spa: Path = SPA) -> list[tuple[str, int]]:
    html = (spa / "index.html").read_text()
    rows = [
        (rel, len(gzip.compress((spa / rel.lstrip("/")).read_bytes(), 9)))
        for rel in initial_assets(html)
    ]
    inline = "".join(INLINE_STYLE.findall(html))
    if inline:
        rows.append(("index.html <style>", len(gzip.compress(inline.encode(), 9))))
    return rows


def game_ids(source: Path = GAME_IDS_FILE) -> list[str]:
    """The game ids, read from the API's `GameId` enum (the one list of games)."""
    return re.findall(r'^\s+[A-Z_]+ = "([a-z0-9-]+)"', source.read_text(), re.M)


def static_closure(spa: Path, names: list[str]) -> list[str]:
    """These files and everything they import statically, by file name (breadth first)."""
    seen = list(dict.fromkeys(names))
    for name in seen:
        path = spa / name
        if not path.is_file():
            continue
        for dep in STATIC_IMPORT.findall(path.read_text(encoding="utf-8")):
            base = dep.removeprefix("./")
            if base not in seen:
                seen.append(base)
    return seen


def measure_games(spa: Path, ids: list[str]) -> tuple[list[tuple[str, int, list[str]]], list[str]]:
    """(game, gzipped bytes, files) for each game, and the problems found."""
    html = (spa / "index.html").read_text()
    initial = static_closure(spa, [a.lstrip("/") for a in initial_assets(html)])
    problems = [f"{n} is part of the first load" for n in initial if ".game-" in n]
    rows: list[tuple[str, int, list[str]]] = []
    for game in ids:
        entry = sorted(p.name for p in spa.glob(f"{game}.game-*.js"))
        if len(entry) != 1:
            problems.append(f"{game}: expected one {game}.game-*.js chunk, found {len(entry)}")
            continue
        files = [f for f in static_closure(spa, entry) if f not in initial]
        size = sum(len(gzip.compress((spa / f).read_bytes(), 9)) for f in files)
        rows.append((game, size, files))
    return rows, problems


def main(spa: Path = SPA) -> int:
    if not (spa / "index.html").is_file():
        print(f"no build in {spa}: run `npm run build` in client/", file=sys.stderr)
        return 2
    rows = measure(spa)
    for rel, size in rows:
        print(f"{size / 1024:7.1f} KB  {rel}")
    total = sum(size for _, size in rows)
    print(f"{total / 1024:7.1f} KB  total (budget {BUDGET // 1024} KB)")
    failed = total > BUDGET

    games, problems = measure_games(spa, game_ids())
    for game, size, files in games:
        print(
            f"{size / 1024:7.1f} KB  game {game} "
            f"({len(files)} files, budget {GAME_BUDGET // 1024} KB)"
        )
        if size > GAME_BUDGET:
            problems.append(f"game {game} is {size / 1024:.1f} KB gzipped")
    for problem in problems:
        print(f"FAIL  {problem}", file=sys.stderr)
    return 1 if failed or problems else 0


if __name__ == "__main__":
    sys.exit(main())
