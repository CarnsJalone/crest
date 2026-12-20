"""Vendor Lucide icons (ISC) into crest/web/icons.json: {name: inner SVG markup}.

Usage: python tools/vendor_icons.py [extra-icon ...]
Re-run after adding names to ICONS (or to pull icons the config uses). Pinned version: no drift.
"""

import json
import re
import sys
import urllib.request
from pathlib import Path

VERSION = "1.94.0"
URL = "https://cdn.jsdelivr.net/npm/lucide-static@{v}/icons/{name}.svg"
OUT = Path(__file__).resolve().parent.parent / "crest/web/icons.json"
ICONS = [
    "activity",
    "alert-circle",
    "battery-low",
    "calendar-check",
    "calendar-clock",
    "chart-column",
    "check",
    "chevron-left",
    "chevron-right",
    "circle",
    "circle-alert",
    "circle-help",
    "cloud",
    "droplet",
    "ellipsis",
    "eye-off",
    "footprints",
    "hash",
    "heart",
    "house",
    "life-buoy",
    "lock",
    "moon",
    "scan-heart",
    "shuffle",
    "smartphone",
    "sun",
    "timer",
    "waves",
    "wind",
    "x",
]


def fetch(name: str) -> str | None:
    try:
        with urllib.request.urlopen(URL.format(v=VERSION, name=name), timeout=20) as r:
            svg = r.read().decode()
    except OSError:
        return None
    inner = re.search(r"<svg[^>]*>(.*)</svg>", svg, re.S)
    return re.sub(r"\s+", " ", inner.group(1)).strip() if inner else None


def main() -> int:
    current = json.loads(OUT.read_text()) if OUT.exists() else {}
    names = sorted(set(ICONS) | set(sys.argv[1:]) | set(current) - {"_license"})
    out = {"_license": f"Lucide v{VERSION}, ISC license, https://lucide.dev"}
    missing = []
    for name in names:
        body = fetch(name)
        if body is None:
            missing.append(name)
        else:
            out[name] = body
    OUT.write_text(json.dumps(out, indent=1, sort_keys=True) + "\n")
    print(f"wrote {len(out) - 1} icons to {OUT}" + (f"; missing: {missing}" if missing else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
