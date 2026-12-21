"""The background worker: every few seconds, send the check-backs that are due.

One asyncio task in the web process (there is only ever one instance). The database work runs in
a thread so it never blocks requests. Tests call `Dispatcher.dispatch_due` directly instead.
"""

import asyncio
import logging
from collections.abc import Callable
from contextlib import suppress
from datetime import datetime

import anyio.to_thread
from sqlalchemy.orm import Session, sessionmaker

from crest.db import session_scope
from crest.services.notify import Dispatcher
from crest.settings import Settings

log = logging.getLogger("crest.scheduler")


def tick(factory: sessionmaker[Session], clock: Callable[[], datetime], settings: Settings) -> None:
    with session_scope(factory) as session:
        Dispatcher(
            session,
            clock,
            grace_seconds=settings.check_back_grace_seconds,
            public_url=settings.public_url,
            vapid_subject=settings.vapid_subject,
            vapid_private_key=settings.vapid_private_key,
        ).dispatch_due()


async def run(
    factory: sessionmaker[Session],
    clock: Callable[[], datetime],
    settings: Settings,
) -> None:
    while True:
        await asyncio.sleep(settings.scheduler_interval_seconds)
        try:
            await anyio.to_thread.run_sync(tick, factory, clock, settings)
        except Exception:
            log.exception("check-back dispatch failed; will try again")


async def stop(task: asyncio.Task[None]) -> None:
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task
