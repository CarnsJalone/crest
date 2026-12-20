"""Fail if first-load CSS+JS (gzipped) exceeds the mobile budget (PLAN.md section 5)."""

import gzip
import re
import sys
from pathlib import Path

BUDGET = 100 * 1024
SRC = Path(__file__).resolve().parent.parent
LAYOUT = SRC / "crest/components/Layout.jinja"
STATIC = SRC / "crest/static"


def main() -> int:
    assets = re.findall(r"static\('([^']+\.(?:css|js))'\)", LAYOUT.read_text())
    total = 0
    for rel in assets:
        size = len(gzip.compress((STATIC / rel).read_bytes(), 9))
        total += size
        print(f"{size / 1024:7.1f} KB  {rel}")
    print(f"{total / 1024:7.1f} KB  total (budget {BUDGET // 1024} KB)")
    return 0 if total <= BUDGET else 1


if __name__ == "__main__":
    sys.exit(main())
