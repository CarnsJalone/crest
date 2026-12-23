"""A thin, typed layer over the podman CLI, and just enough HTTP to talk to a container."""

import http.client
import json
import subprocess
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from email.message import Message
from http.cookiejar import CookieJar
from typing import Any

READY_SECONDS = 30.0
POLL_SECONDS = 0.1


def podman(*args: str, check: bool = True, timeout: float = 60) -> subprocess.CompletedProcess[str]:
    """Run podman; stderr is folded into stdout, so logs keep their order."""
    done = subprocess.run(
        ["podman", *args],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        errors="replace",
        timeout=timeout,
    )
    if check and done.returncode != 0:
        # Not an AssertionError: podman itself failing must not pass for a known gap (xfail).
        raise RuntimeError(f"podman {' '.join(args)} exited {done.returncode}:\n{done.stdout}")
    return done


@dataclass
class Reply:
    status: int
    headers: Message
    body: bytes

    @property
    def text(self) -> str:
        return self.body.decode()

    def json(self) -> Any:
        return json.loads(self.body)


class Client:
    """One browser-like visitor: it keeps its cookies, so signing in sticks."""

    def __init__(self, base: str):
        self.base = base
        self._open = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),  # the container is local; skip any host proxy
            urllib.request.HTTPCookieProcessor(CookieJar()),
        ).open

    def request(self, method: str, path: str, body: object = None) -> Reply:
        request = urllib.request.Request(
            self.base + path,
            data=None if body is None else json.dumps(body).encode(),
            headers={} if body is None else {"Content-Type": "application/json"},
            method=method,
        )
        try:
            with self._open(request, timeout=10) as r:
                return Reply(r.status, r.headers, r.read())
        except urllib.error.HTTPError as e:
            with e:
                return Reply(e.code, e.headers, e.read())

    def get(self, path: str) -> Reply:
        return self.request("GET", path)

    def post(self, path: str, body: object) -> Reply:
        return self.request("POST", path, body)


@dataclass
class Container:
    name: str
    port: int  # inside the container; the host one is picked by podman

    def logs(self) -> str:
        return podman("logs", self.name, check=False).stdout

    def inspect(self, template: str) -> str:
        return podman("inspect", "--format", template, self.name).stdout.strip()

    def exec(self, *command: str) -> str:
        return podman("exec", self.name, *command).stdout

    def url(self) -> str:
        found = podman("port", self.name, f"{self.port}/tcp").stdout.split()
        return f"http://{found[0]}"

    def client(self) -> Client:
        return Client(self.url())

    def wait_ready(self) -> None:
        deadline = time.monotonic() + READY_SECONDS
        client: Client | None = None
        while time.monotonic() < deadline:
            status = self.inspect("{{.State.Status}}")
            if status in ("exited", "stopped"):
                code = self.inspect("{{.State.ExitCode}}")
                raise AssertionError(f"crest exited {code} before it was ready:\n{self.logs()}")
            try:
                client = client or self.client()
                if client.get("/ready").status == 200:
                    return
            except (OSError, http.client.HTTPException, RuntimeError, IndexError):
                pass  # not listening yet, or it died between the two calls
            time.sleep(POLL_SECONDS)
        raise AssertionError(f"crest was not ready in {READY_SECONDS:.0f} s:\n{self.logs()}")

    def wait_exit(self) -> int:
        try:
            return int(podman("wait", self.name, timeout=READY_SECONDS).stdout.split()[-1])
        except subprocess.TimeoutExpired:
            raise AssertionError(f"the container should have exited:\n{self.logs()}") from None

    def stop(self, grace: int = 10) -> int:
        """`podman stop`, then the exit code."""
        podman("stop", "--time", str(grace), self.name)
        return int(self.inspect("{{.State.ExitCode}}"))
