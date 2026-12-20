"""Fail if the first-load CSS+JS (gzipped) of the built web app exceeds the mobile budget.

First load = what index.html pulls in up front: its scripts, stylesheets, modulepreloads and any
inline <style>. Lazy route chunks (reports, Chart.js, the dev gallery) are not on the path.
"""

import gzip
import re
import sys
from pathlib import Path

BUDGET = 100 * 1024
SPA = Path(__file__).resolve().parent.parent / "crest/spa"
ASSET = re.compile(r"""<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+\.(?:css|js))["']""")
INLINE_STYLE = re.compile(r"<style[^>]*>(.*?)</style>", re.S)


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


def main(spa: Path = SPA) -> int:
    if not (spa / "index.html").is_file():
        print(f"no build in {spa}: run `npm run build` in client/", file=sys.stderr)
        return 2
    rows = measure(spa)
    for rel, size in rows:
        print(f"{size / 1024:7.1f} KB  {rel}")
    total = sum(size for _, size in rows)
    print(f"{total / 1024:7.1f} KB  total (budget {BUDGET // 1024} KB)")
    return 0 if total <= BUDGET else 1


if __name__ == "__main__":
    sys.exit(main())
