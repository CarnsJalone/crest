"""Step-by-step instructions for moving the items made in the app into the config files.

`build_directions` is pure (it takes a `Probe`), so every branch is unit-tested without touching the
real machine; `probe` looks at the running server. Plain sentences only: the UI renders them as is.
"""

import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path

from crest.config.effective import Mode


@dataclass(frozen=True)
class Probe:
    mode: Mode
    config_dir: str  # absolute path of the configured config dir
    config_dir_exists: bool
    using_examples: bool  # files mode, but running on the bundled example
    in_container: bool
    container_name: str | None
    git_root: str | None  # nearest repository above the config dir, if any
    git_ignored: bool  # that repository ignores the config dir
    crest_cmd: str  # how to run the CLI here


def _git(*args: str) -> subprocess.CompletedProcess[str] | None:
    if shutil.which("git") is None:
        return None
    return subprocess.run(["git", *args], capture_output=True, text=True, check=False)


def probe(mode: Mode, config_dir: Path, using_examples: bool) -> Probe:
    absolute = config_dir.resolve()
    in_container = Path("/.dockerenv").exists() or Path("/run/.containerenv").exists()
    root: str | None = None
    ignored = False
    anchor = absolute if absolute.exists() else absolute.parent
    if anchor.exists():
        found = _git("-C", str(anchor), "rev-parse", "--show-toplevel")
        if found is not None and found.returncode == 0:
            root = found.stdout.strip()
            check = _git("-C", root, "check-ignore", "-q", str(absolute))
            ignored = check is not None and check.returncode == 0
    return Probe(
        mode=mode,
        config_dir=str(absolute),
        config_dir_exists=absolute.exists(),
        using_examples=using_examples,
        in_container=in_container,
        container_name=os.environ.get("HOSTNAME") if in_container else None,
        git_root=root,
        git_ignored=ignored,
        crest_cmd="crest" if shutil.which("crest") else "uv run crest",
    )


def build_directions(p: Probe, scope: str = "all") -> list[str]:
    """`scope` is `app` when the zip holds only what was made in the app: it joins the files that
    are already there instead of replacing them."""
    only_mine = scope == "app" and p.mode == "files"
    if only_mine:
        steps = [
            "Unzip crest-config.zip. It holds only what you made here, in the folders swells/, "
            "breaks/ and principles/ (and crest.yaml, if the settings are yours)."
        ]
    else:
        steps = [
            "Unzip crest-config.zip. It holds crest.yaml and the folders swells/, breaks/ and "
            "principles/."
        ]

    if p.in_container:
        where = (
            f"the folder on your computer that you mount at {p.config_dir} "
            f"(it is the -v option you started the container with)"
        )
        steps.append(
            f"Copy the unzipped files into {where}, next to the files already there."
            if only_mine
            else f"Copy the unzipped files into {where}, replacing what is there."
        )
    elif p.mode == "app":
        steps.append(
            "This server has no config files yet. Make a folder for them, copy the unzipped "
            "files in, and set CREST_CONFIG_DIR to that folder."
        )
    elif p.using_examples:
        steps.append(
            "This server is running on the bundled example config. Make a new folder for your own "
            "config, copy the unzipped files in, and set CREST_CONFIG_DIR to that folder."
        )
    elif only_mine:
        steps.append(
            f"Copy the unzipped files into {p.config_dir}, next to the files already there."
        )
    else:
        steps.append(
            f"Copy the unzipped files into {p.config_dir}, replacing what is there. Keep a copy of "
            f"the old files first if you want to compare."
        )

    target = p.config_dir
    if p.in_container:
        name = p.container_name or "your container"
        steps.append(f"Check them: docker exec {name} {p.crest_cmd} validate {target}")
        steps.append(f"Restart the server: docker restart {name}")
    else:
        steps.append(f"Check them: {p.crest_cmd} validate {target}")
        steps.append(
            "Stop the server and start it again the way you usually do. "
            "(On a development machine: uv run uvicorn crest.main:create_app --factory)"
        )

    steps.append(
        "After the restart, everything you made here comes from your files and shows as "
        "read-only in Shape. Change it in the YAML from now on."
    )

    if p.git_root and p.git_ignored:
        steps.append(
            "Your config is personal, and the repository around it ignores it on purpose. Keep it "
            "in its own private repository: "
            f'cd {target} && git init && git add . && git commit -m "crest config"'
        )
    elif p.git_root:
        steps.append(
            "Put it under source control: "
            f"git -C {p.git_root} add {target} && "
            f'git -C {p.git_root} commit -m "Update crest config"'
        )
    else:
        steps.append(
            "Put the folder under version control, for example a private git repository, so you "
            "can see every change and undo one."
        )
    return steps
