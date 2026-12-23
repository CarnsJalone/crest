"""Fixtures for the container tests. Everything made here is removed by its exact name."""

import os
import shutil
import uuid
from collections.abc import Iterator, Mapping, Sequence
from pathlib import Path

import pytest
from podman import Container, podman

FIXTURE_CONFIG = Path(__file__).resolve().parents[1] / "api" / "fixtures" / "config"
ADMIN = {"username": "sam", "password": "correct horse"}
RUN_ID = (os.environ.get("PYTEST_XDIST_TESTRUNUID") or uuid.uuid4().hex)[:12]


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption("--image", help="the local image to test (run.sh passes it)")


# Releases that shipped before the `known_gap` defects were fixed. Anything else, a local build
# included, must pass those tests.
GAPPED_VERSIONS = {"0.1.0", "0.2.1", "0.2.2"}
known_gap = pytest.mark.known_gap


def pytest_configure(config: pytest.Config) -> None:
    config.addinivalue_line("markers", "known_gap(reason): expected to fail on old releases")


@pytest.fixture(autouse=True)
def _expect_known_gaps(request: pytest.FixtureRequest) -> None:
    gap = request.node.get_closest_marker("known_gap")
    if gap is None:
        return
    label = '{{index .Labels "org.opencontainers.image.version"}}'
    ref = request.getfixturevalue("image")
    version = podman("image", "inspect", "--format", label, ref).stdout.strip()
    if version in GAPPED_VERSIONS:
        request.applymarker(
            pytest.mark.xfail(reason=gap.args[0], strict=False, raises=AssertionError)
        )


def unique(kind: str) -> str:
    return f"crest-test-{RUN_ID}-{kind}-{uuid.uuid4().hex[:6]}"


class Containers:
    """Starts containers, and remembers each container and volume so it can remove them."""

    def __init__(self, image: str):
        self.image = image
        self.made: list[Container] = []
        self.volumes: list[str] = []

    def __call__(
        self,
        *,
        env: Mapping[str, str] | None = None,
        port: int = 8000,
        volume: str | bool = True,
        args: Sequence[str] = (),
        command: Sequence[str] = (),
        ready: bool = True,
    ) -> Container:
        """`volume`: True for a new one on /data, a name to reuse one, False for none."""
        container = Container(unique("c"), port)
        # Remembered before it exists, so a failed or interrupted start is still cleaned up.
        self.made.append(container)
        options = ["--name", container.name, "--label", f"crest-test={RUN_ID}", "--pull=never"]
        options += ["--publish", f"127.0.0.1::{port}"]
        if volume:
            name = volume if isinstance(volume, str) else unique("v")
            if name not in self.volumes:
                self.volumes.append(name)
                podman("volume", "create", "--label", f"crest-test={RUN_ID}", name)
            options += ["--volume", f"{name}:/data"]
        for key, value in (env or {}).items():
            options += ["--env", f"{key}={value}"]
        podman("run", "--detach", *options, *args, self.image, *command)
        if ready:
            container.wait_ready()
        return container

    def remove(self, container: Container) -> None:
        podman("rm", "--force", "--ignore", "--time", "0", container.name, check=False)

    def close(self) -> None:
        for container in self.made:
            print(f"---- logs of {container.name} ----\n{container.logs()}")
            self.remove(container)
        for name in self.volumes:
            podman("volume", "rm", name, check=False)


@pytest.fixture(scope="session")
def image(request: pytest.FixtureRequest) -> str:
    ref = request.config.getoption("--image")
    if not ref:
        pytest.fail("no --image: run ./test/container/run.sh --<tag>", pytrace=False)
    if podman("image", "exists", ref, check=False).returncode != 0:
        pytest.fail(f"no local image {ref}: pull or build it first", pytrace=False)
    return ref


@pytest.fixture
def crest(image: str) -> Iterator[Containers]:
    containers = Containers(image)
    try:
        yield containers
    finally:
        containers.close()


@pytest.fixture(scope="module")
def _shared(image: str) -> Iterator[Container]:
    containers = Containers(image)
    try:
        yield containers()
    finally:
        containers.close()


@pytest.fixture
def ready(_shared: Container) -> Iterator[Container]:
    """One default container per module, for checks that change nothing."""
    yield _shared
    # Printed per test, so a failure shows the logs even while the container lives on.
    print(f"---- logs of {_shared.name} ----\n{_shared.logs()}")


def mountable(folder: Path) -> Path:
    """Readable by the image's uid 999 whatever the umask and pytest's 0700 temp dirs say."""
    for path in [folder, *folder.rglob("*")]:
        path.chmod(0o755 if path.is_dir() else 0o644)
    return folder


@pytest.fixture
def config_dir(tmp_path: Path) -> Path:
    """A copy of the fixture config: `:Z` relabels what it mounts, so never the original."""
    return mountable(Path(shutil.copytree(FIXTURE_CONFIG, tmp_path / "config")))
