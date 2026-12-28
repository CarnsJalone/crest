"""The live config as the app shows it: swells, breaks, principles, greeting, profile."""

import random
from collections.abc import Callable, Sequence
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from crest.breaks import REGISTRY
from crest.config.builtin import load_builtin
from crest.config.model import KINDS, json_schema
from crest.config.validator import Severity, validate_payload
from crest.models.base import utcnow
from crest.models.break_ import Break
from crest.models.enums.break_type import BreakType
from crest.models.enums.principle_scope import PrincipleScope
from crest.models.swell import Swell
from crest.repositories.config import ConfigRepo
from crest.repositories.reports import ReportRepo
from crest.repositories.support import SupportRepo
from crest.schemas.config import (
    BreakDetail,
    BreakOut,
    GreetingOut,
    IssueOut,
    PrincipleOut,
    ProfileOut,
    RandomPick,
    StepOut,
    SwellDetail,
    SwellOut,
    SwellsOut,
    ValidationOut,
)
from crest.services.errors import Invalid, NotFound, require


def swell_out(s: Swell) -> SwellOut:
    return SwellOut(
        id=s.id, name=s.name, description=s.description, icon=s.icon, intensity=s.intensity_enabled
    )


# Stands down while a person's contact break is offered: the two do the same job.
REPLACED_BY_CONTACT = "call-a-friend"


def reach_out_summary(names: Sequence[str]) -> str:
    """ "Sam, one tap away.", "Sam or Kit, ...", "Sam, Kit or Ola, ..."."""
    *rest, last = names
    who = f"{', '.join(rest)} or {last}" if rest else last
    return f"{who}, one tap away."


def break_out(b: Break, default_minutes: int, summary: str | None = None) -> BreakOut:
    """A break as the app sees it: the timer and both button texts are always resolved."""
    strategy = REGISTRY[b.type]
    return BreakOut(
        id=b.id,
        name=b.name,
        description=b.description,
        icon=b.icon,
        type=b.type,
        steps=[StepOut(**st) for st in b.steps],
        games=b.games,
        minutes=b.minutes or default_minutes,
        start_label=b.start_label or strategy.default_start_label,
        done_label=b.done_label or strategy.default_done_label,
        summary=summary,
    )


class ConfigService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = utcnow,
        rng: random.Random | None = None,
        *,
        user_id: str | None = None,
    ):
        self.repo = ConfigRepo(session)
        self.rng = rng or random.Random()
        self.support = SupportRepo(session, user_id) if user_id is not None else None
        self.reports = ReportRepo(session, user_id) if user_id is not None else None

    def _version(self, version_id: int | None = None) -> int:
        return (
            version_id
            if version_id is not None
            else require(self.repo.current_version_id(), "config")
        )

    # ---- reaching out ------------------------------------------------------------------------

    def _contact_names(self) -> list[str]:
        """Who a contact break can reach: empty unless switched on and there is someone."""
        if self.support is None:
            return []
        settings = self.support.settings()
        if settings is None or not settings.reach_out_enabled:
            return []
        return [c.name for c in self.support.contacts()]

    def _ready(self) -> bool:
        return bool(self._contact_names()) and bool(self._contact_breaks())

    def _contact_breaks(self) -> list[Break]:
        return self.repo.breaks_of_type(BreakType.TRUSTED_CONTACT)

    # ---- membership (used by the session service to validate references) ---------------------

    def has_swell(self, swell_id: str, version_id: int | None = None) -> bool:
        return swell_id in self.repo.swell_ids(self._version(version_id))

    def offers_break(self, swell_id: str, break_id: str, version_id: int | None = None) -> bool:
        row = self.repo.break_(break_id)
        if row is not None and row.type is BreakType.TRUSTED_CONTACT:
            return row.archived_at is None and bool(self._contact_names())
        if break_id == REPLACED_BY_CONTACT and self._ready():
            return False
        return break_id in self.repo.swell_break_ids(swell_id, self._version(version_id))

    def break_minutes(self) -> int:
        return require(self.repo.profile(), "profile").break_minutes

    def break_out(self, b: Break) -> BreakOut:
        summary = None
        if b.type is BreakType.TRUSTED_CONTACT and (names := self._contact_names()):
            summary = reach_out_summary(names)
        return break_out(b, self.break_minutes(), summary)

    def swell_intensity(self, swell_id: str) -> bool:
        s = self.repo.swell(swell_id)
        return bool(s and s.intensity_enabled)

    # ---- picking at random -------------------------------------------------------------------

    def break_pool(self) -> list[str]:
        """Every break in the current library that can be started, whatever its swell. Sorted,
        so a seeded rng picks the same one every time."""
        ids = list(self.repo.break_ids(self._version()))
        pool = [
            b.id
            for b in self.repo.breaks(ids)
            if REGISTRY[b.type].available and b.type is not BreakType.TRUSTED_CONTACT
        ]
        if self._ready():
            pool = [i for i in pool if i != REPLACED_BY_CONTACT]
            pool += [b.id for b in self._contact_breaks()]
        return sorted(pool)

    def random_break_id(self, *, avoid: Sequence[str] = ()) -> str:
        """A break not in `avoid` (in the order they ran); once all have been, just not the
        latest one; with a single break, that one."""
        pool = self.break_pool()
        if not pool:
            raise Invalid("there are no breaks to pick from yet")
        for blocked in (set(avoid), set(avoid[-1:])):
            left = [b for b in pool if b not in blocked]
            if left:
                return self.rng.choice(left)
        return self.rng.choice(pool)

    # ---- swells and breaks -------------------------------------------------------------------

    def swells(self) -> SwellsOut:
        vid = self._version()
        return SwellsOut(
            config_version_id=vid, swells=[swell_out(s) for s in self.repo.swells(vid)]
        )

    def _offered(self, swell_id: str) -> SwellDetail:
        """A swell with its breaks in the library's order."""
        vid = self._version()
        row = self.repo.swell(swell_id)
        if row is None or swell_id not in self.repo.swell_ids(vid):
            raise NotFound(f"swell {swell_id!r} is not in the current config")
        breaks = [
            b
            for b in self.repo.breaks(self.repo.swell_break_ids(swell_id, vid))
            if b.type is not BreakType.TRUSTED_CONTACT
        ]
        if self._ready():
            breaks = [b for b in breaks if b.id != REPLACED_BY_CONTACT] + self._contact_breaks()
        return SwellDetail(swell=swell_out(row), breaks=[self.break_out(b) for b in breaks])

    def swell(self, swell_id: str) -> SwellDetail:
        """A swell as this person sees it: the break they asked to have suggested first (on
        Reports) leads, everything else keeps its order."""
        detail = self._offered(swell_id)
        settings = self.reports.settings() if self.reports else None
        if settings and settings.first_break_id:
            detail.breaks.sort(key=lambda b: b.id != settings.first_break_id)  # stable
        return detail

    def break_(self, break_id: str) -> BreakDetail:
        vid = self._version()
        row = self.repo.break_(break_id)
        # A contact break is linked to no swell, and one already running must still open.
        if row is None or (
            row.type is not BreakType.TRUSTED_CONTACT and break_id not in self.repo.break_ids(vid)
        ):
            raise NotFound(f"break {break_id!r} is not in the current config")
        principles = self.repo.principles(self.repo.break_principle_ids(break_id, vid))
        return BreakDetail(
            chosen=self.break_out(row),
            principles=[PrincipleOut.model_validate(p) for p in principles],
        )

    def random_break(self, swell_id: str) -> RandomPick:
        detail = self._offered(swell_id)  # the order plays no part in a random pick
        if not detail.breaks:
            raise Invalid("this swell has no breaks to pick from")
        return RandomPick(chosen=self.rng.choice(detail.breaks), candidates=len(detail.breaks))

    def principles(self, scope: PrincipleScope | None = None) -> list[PrincipleOut]:
        return [PrincipleOut.model_validate(p) for p in self.repo.active_principles(scope)]

    # ---- copy --------------------------------------------------------------------------------

    def profile(self) -> ProfileOut:
        return ProfileOut.model_validate(require(self.repo.profile(), "profile"))

    def greeting(self, name: str) -> GreetingOut:
        """A greeting for `name`, the signed-in person's display name."""
        texts = self.repo.greetings(self._version())
        return GreetingOut(text=self.rng.choice(texts).replace("{name}", name))

    # ---- the files ---------------------------------------------------------------------------

    @staticmethod
    def schema(kind: str) -> dict[str, Any]:
        if kind not in KINDS:
            raise NotFound(f"no schema for {kind!r}")
        return json_schema(kind)

    @staticmethod
    def validate(data: Any) -> ValidationOut:
        """Validate a config payload `{crest, swells, breaks, principles}`. Never raises."""
        bundle, issues = validate_payload(data, base=load_builtin())
        errs = [
            IssueOut(where=i.where, message=i.message)
            for i in issues
            if i.severity is Severity.ERROR
        ]
        warns = [
            IssueOut(where=i.where, message=i.message)
            for i in issues
            if i.severity is Severity.WARNING
        ]
        return ValidationOut(valid=bundle is not None and not errs, errors=errs, warnings=warns)
