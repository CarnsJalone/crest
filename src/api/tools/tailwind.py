"""Build the CSS with the pinned Tailwind v4 standalone CLI (no Node). Used locally and in Docker.

Usage: python tools/tailwind.py build|watch
The binary is downloaded once into .tools/ (gitignored) and its sha256 is verified.
"""

import hashlib
import os
import platform
import subprocess
import sys
import urllib.request
from pathlib import Path

VERSION = "v4.3.5"
SHA256 = {
    "linux-x64": "e47695cee3f0d90623a91f3939b08bdee610eb5ad99340adff9d4145b284d6cc",
    "linux-arm64": "ffcd0d21dbd7c605dc12743ff0c0b47debc963c86b399674084c1c8f2c96ecad",
    "macos-arm64": "f3f4f5d1727e2b693b8f1c9a1492b5dd87008c86ea286bee1589cb458e6235fc",
}
SRC = Path(__file__).resolve().parent.parent
IN, OUT = SRC / "crest/static/src/app.css", SRC / "crest/static/dist/app.css"


def target() -> str:
    os_name = {"Linux": "linux", "Darwin": "macos"}.get(platform.system(), "?")
    arch = {"x86_64": "x64", "amd64": "x64", "aarch64": "arm64", "arm64": "arm64"}.get(
        platform.machine().lower(), "?"
    )
    key = f"{os_name}-{arch}"
    if key not in SHA256:
        sys.exit(f"no pinned Tailwind binary for {key}")
    return key


def binary() -> Path:
    key = target()
    path = SRC / ".tools" / f"tailwindcss-{VERSION}-{key}"
    if not path.exists():
        url = f"https://github.com/tailwindlabs/tailwindcss/releases/download/{VERSION}/tailwindcss-{key}"
        print(f"downloading {url}", file=sys.stderr)
        with urllib.request.urlopen(url, timeout=120) as r:
            data = r.read()
        if hashlib.sha256(data).hexdigest() != SHA256[key]:
            sys.exit("Tailwind binary checksum mismatch; refusing to run it")
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(data)
        path.chmod(0o755)
    return path


def main() -> int:
    mode = sys.argv[1] if len(sys.argv) > 1 else "build"
    args = [str(binary()), "-i", str(IN), "-o", str(OUT)]
    args += ["--watch"] if mode == "watch" else ["--minify"]
    return subprocess.call(args, cwd=SRC, env={**os.environ})


if __name__ == "__main__":
    sys.exit(main())
