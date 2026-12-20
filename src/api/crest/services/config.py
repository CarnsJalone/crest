"""The live config as the app shows it: swells, breaks, principles, greeting, profile."""

import random
from collections.abc import Callable
from datetime import datetime
from typing import Any

from sqlalchemy.orm import Session

from api.crest import models as m
from api.crest.config.model import KINDS, json_schema
from api.crest.config.validator import Severity, validate_payload
from api.crest.models.enums import PrincipleScope
from api.crest.repositories.config import ConfigRepo
from api.crest.schemas.config import (
    BreakDetail,
    BreakOut,
    GreetingOut,
    IssueOut,
    PrincipleOut,
    ProfileOut,
    RandomPick,
    SwellDetail,
    SwellOut,
    SwellsOut,
    ValidationOut,
)
from api.crest.services.errors import NotFound, require


def swell_out(s: m.Swell) -> SwellOut:
    return SwellOut(
        id=s.id, name=s.name, description=s.description, icon=s.icon, intensity=s.intensity_enabled
    )


class ConfigService:
    def __init__(
        self,
        session: Session,
        now: Callable[[], datetime] = m.utcnow,
        rng: random.Random | None = None,
    ):
        self.repo = ConfigRepo(session)
        self.rng = rng or random.Random()

    def _version(self, version_id: int | None = None) -> int:
        return (
            version_id
            if version_id is not None
            else require(self.repo.current_version_id(), "config")
        )

    # ---- membership (used by the session service to validate references) ---------------------

    def has_swell(self, swell_id: str, version_id: int | None = None) -> bool:
        return swell_id in self.repo.swell_ids(self._version(version_id))

    def offers_break(self, swell_id: str, break_id: str, version_id: int | None = None) -> bool:
        return break_id in self.repo.swell_break_ids(swell_id, self._version(version_id))

    def swell_intensity(self, swell_id: str) -> bool:
        s = self.repo.swell(swell_id)
        return bool(s and s.intensity_enabled)

    # ---- swells and breaks -------------------------------------------------------------------

    def swells(self) -> SwellsOut:
        vid = self._version()
        return SwellsOut(
            config_version_id=vid, swells=[swell_out(s) for s in self.repo.swells(vid)]
        )

    def swell(self, swell_id: str) -> SwellDetail:
        vid = self._version()
        row = self.repo.swell(swell_id)
        if row is None or swell_id not in self.repo.swell_ids(vid):
            raise NotFound(f"swell {swell_id!r} is not in the current config")
        breaks = self.repo.breaks(self.repo.swell_break_ids(swell_id, vid))
        return SwellDetail(
            swell=swell_out(row), breaks=[BreakOut.model_validate(b) for b in breaks]
        )

    def break_(self, break_id: str) -> BreakDetail:
        vid = self._version()
        row = self.repo.break_(break_id)
        if row is None or break_id not in self.repo.break_ids(vid):
            raise NotFound(f"break {break_id!r} is not in the current config")
        principles = self.repo.principles(self.repo.break_principle_ids(break_id, vid))
        return BreakDetail(
            chosen=BreakOut.model_validate(row),
            principles=[PrincipleOut.model_validate(p) for p in principles],
        )

    def random_break(self, swell_id: str) -> RandomPick:
        detail = self.swell(swell_id)
        return RandomPick(chosen=self.rng.choice(detail.breaks), candidates=len(detail.breaks))

    def principles(self, scope: PrincipleScope | None = None) -> list[PrincipleOut]:
        return [PrincipleOut.model_validate(p) for p in self.repo.active_principles(scope)]

    # ---- copy --------------------------------------------------------------------------------

    def profile(self) -> ProfileOut:
        return ProfileOut.model_validate(require(self.repo.profile(), "profile"))

    def greeting(self) -> GreetingOut:
        texts = self.repo.greetings(self._version())
        name = require(self.repo.profile(), "profile").name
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
        bundle, issues = validate_payload(data)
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
