"""Slow down guessing. In memory, which is right for one instance; it forgets on restart."""

from collections import defaultdict, deque
from collections.abc import Callable
from datetime import datetime, timedelta

from crest.models.base import utcnow
from crest.services.errors import TooManyAttempts

WINDOW = timedelta(minutes=15)
LIMIT = 10


class Throttle:
    def __init__(self, now: Callable[[], datetime] = utcnow):
        self.now = now
        self._fails: dict[str, deque[datetime]] = defaultdict(deque)

    def _recent(self, key: str) -> deque[datetime]:
        q = self._fails[key]
        cutoff = self.now() - WINDOW
        while q and q[0] <= cutoff:
            q.popleft()
        if not q:
            self._fails.pop(key, None)
        return q

    def check(self, *keys: str) -> None:
        """Raise `TooManyAttempts` when any key has used up its failures."""
        for key in keys:
            q = self._recent(key)
            if len(q) >= LIMIT:
                wait = max(1, int((q[0] + WINDOW - self.now()).total_seconds()))
                raise TooManyAttempts(
                    f"too many failed sign-ins; try again in {wait} seconds", retry_after=wait
                )

    def fail(self, *keys: str) -> None:
        for key in keys:
            self._fails[key].append(self.now())

    def clear(self, key: str) -> None:
        self._fails.pop(key, None)
