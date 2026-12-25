"""Shape: make swells, breaks and principles in the app, preview them as YAML, bring them ashore.

Items made here live in `config_item` and are merged with the config files (files win). Every write
validates the merged config, saves, and syncs it as a new config version in one commit. The config
directory itself is never written; export is a download.
"""

import io
import zipfile
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from typing import Any

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from crest.bootstrap import ShapeContext
from crest.breaks import REGISTRY
from crest.config import model as cfg
from crest.config.directions import Probe, build_directions, probe
from crest.config.effective import (
    ITEM_KINDS,
    LINK_KIND,
    LINK_PAIRS,
    AppItem,
    Effective,
    Key,
    Placed,
    link_id,
    merge,
)
from crest.config.export import export_files, filename, to_yaml
from crest.config.model import KINDS, Ref
from crest.config.sync import sync_config
from crest.config.validator import ConfigBundle, ConfigIssue, LoadedConfig, Severity, joined
from crest.models.base import utcnow
from crest.models.config_item import ConfigItem
from crest.models.enums.break_type import BreakType
from crest.models.enums.config_source import ConfigSource
from crest.schemas.break_type_out import BreakTypeOut
from crest.schemas.shape import (
    ExportFile,
    ExportOut,
    ExportScope,
    PreviewOut,
    ShapeIssue,
    ShapeItem,
    ShapeItems,
    ShapeOverview,
)
from crest.services.errors import Conflict, InUse, Invalid, NotFound, ReadOnly

# (owner kind, field, kind it names): links can be written from either end
REFS = (
    ("swell", "breaks", "break"),
    ("break", "principles", "principle"),
    ("break", "swells", "swell"),
    ("principle", "breaks", "break"),
)


# the field of the target that names the owner (a break's `swells`, a principle's `breaks`)
REVERSE = {("swell", "break"): "swells", ("break", "principle"): "breaks"}


@dataclass(frozen=True)
class _Export:
    """What an export holds: the items, whether `crest.yaml` is in it, the file numbers it
    continues from, files it replaces (kept under their own path) and those paths."""

    bundle: ConfigBundle
    with_crest: bool
    offsets: dict[str, int]
    paths: dict[Key, str]
    replaced: list[str]


def _key(ref: str) -> Key:
    kind, _, item_id = ref.partition(":")
    return kind, item_id


class InvalidConfig(Invalid):
    def __init__(self, issues: list[ShapeIssue]):
        first = issues[0]
        super().__init__(f"{first.item}: {first.message}")
        self.extra = {"issues": [i.model_dump() for i in issues]}


def _issue(i: ConfigIssue) -> ShapeIssue:
    item, _, rest = i.where.partition(":") if ":" in i.where else (i.where, "", "")
    field, message = "", i.message
    if message.startswith("/") and ": " in message:
        field, _, message = message.partition(": ")
    return ShapeIssue(
        item=i.where if rest else item, field=field, message=message, severity=i.severity.value
    )


class ShapeService:
    def __init__(
        self,
        session: Session,
        ctx: ShapeContext,
        now: Callable[[], datetime] = utcnow,
        probe_env: Callable[[], Probe] | None = None,
    ):
        self.session = session
        self.ctx = ctx
        self.now = now
        self._probe = probe_env or (lambda: probe(ctx.mode, ctx.config_dir, ctx.using_examples))

    # ---- reading ---------------------------------------------------------------------------

    def _rows(self) -> list[ConfigItem]:
        return list(self.session.scalars(select(ConfigItem)).all())

    def _app(self, rows: list[ConfigItem] | None = None) -> list[AppItem]:
        rows = self._rows() if rows is None else rows
        return [AppItem(r.kind, r.id, r.position, r.data) for r in rows]

    def _merge(self, app: list[AppItem], strict: Key | None = None) -> Effective:
        return merge(
            self.ctx.file_bundle,
            app,
            require_swell=True,
            builtin=self.ctx.builtin,
            file_crest=self.ctx.file_crest,
            strict=strict,
        )

    @staticmethod
    def _links(eff: Effective) -> dict[Key, tuple[list[str], list[str]]]:
        """(links, joined) per swell and break, as `kind:id`: the effective links after joining."""
        if eff.bundle is None:
            return {}
        out: dict[Key, tuple[list[str], list[str]]] = {}
        full = joined(eff.bundle)
        for mine, both in zip(eff.bundle.swells, full.swells, strict=True):
            own = {r.id for r in mine.breaks}
            out[("swell", mine.id)] = (
                [f"break:{r.id}" for r in both.breaks],
                [f"break:{r.id}" for r in both.breaks if r.id not in own],
            )
        for mine_b, both_b in zip(eff.bundle.breaks, full.breaks, strict=True):
            own = {r.id for r in mine_b.principles}
            out[("break", mine_b.id)] = (
                [f"principle:{r.id}" for r in both_b.principles],
                [f"principle:{r.id}" for r in both_b.principles if r.id not in own],
            )
        return out

    @staticmethod
    def _removable(
        eff: Effective, links: dict[Key, tuple[list[str], list[str]]]
    ) -> dict[Key, set[str]]:
        """Per owner, the effective links the app can remove: app links, and links written in an
        item made in the app (an app swell's `breaks`, an app break's `swells`, ...)."""
        out: dict[Key, set[str]] = {}

        def add(owner: str, target: str) -> None:
            if target in links.get(_key(owner), ([], []))[0]:
                out.setdefault(_key(owner), set()).add(target)

        for src, dst in eff.bundle.links if eff.bundle else []:
            add(src, dst)
        for p in eff.items:
            if p.origin != "app":
                continue
            me = f"{p.kind}:{p.id}"
            for (owner_kind, target_kind), name in LINK_PAIRS.items():
                if p.kind == owner_kind:
                    for r in p.data.get(name, []):
                        add(me, f"{target_kind}:{r['id']}")
                if p.kind == target_kind:
                    for r in p.data.get(REVERSE[(owner_kind, target_kind)], []):
                        add(f"{owner_kind}:{r['id']}", me)
        return out

    def overview(self) -> ShapeOverview:
        eff = self._merge(self._app())
        links = self._links(eff)
        removable = self._removable(eff, links)
        by_kind: dict[str, list[ShapeItem]] = {k: [] for k in ITEM_KINDS}
        for p in eff.items:
            rank = len(by_kind[p.kind])
            mine, added = links.get((p.kind, p.id), ([], []))
            by_kind[p.kind].append(
                ShapeItem(
                    kind=p.kind,  # type: ignore[arg-type]
                    id=p.id,
                    origin=p.origin,
                    position=rank,
                    data=p.data,
                    status="set_aside" if (p.kind, p.id) in eff.set_aside else "ok",
                    links=mine,
                    joined=added,
                    removable=[x for x in mine if x in removable.get((p.kind, p.id), set())],
                )
            )
        crest = (
            eff.bundle.crest.model_dump(mode="json")
            if eff.bundle
            else next((a.data for a in self._app() if a.kind == "crest"), {})
        )
        return ShapeOverview(
            mode=self.ctx.mode,
            writable=self.ctx.writes_enabled,
            config_dir=str(self.ctx.config_dir),
            using_examples=self.ctx.using_examples,
            items=ShapeItems(
                crest=ShapeItem(
                    kind="crest", id="crest", origin=eff.crest_origin, position=0, data=crest
                ),
                swells=by_kind["swell"],
                breaks=by_kind["break"],
                principles=by_kind["principle"],
            ),
            issues=[_issue(i) for i in eff.issues]
            + [_issue(i) for why in eff.set_aside.values() for i in why],
            break_types=[
                BreakTypeOut(
                    type=t, start_label=b.default_start_label, done_label=b.default_done_label
                )
                for t, b in REGISTRY.items()
                if b.available and b.authorable
            ],
        )

    # ---- writing ---------------------------------------------------------------------------

    def _writable(self) -> None:
        if not self.ctx.writes_enabled:
            raise ReadOnly("saving is turned off on this server")

    @staticmethod
    def _refuse_unauthorable(kind: str, data: dict[str, Any]) -> None:
        if kind != "break" or "type" not in data:
            return
        if not REGISTRY[BreakType(data["type"])].authorable:
            raise Invalid(f"a {data['type']!r} break cannot be made in the app")

    @staticmethod
    def _refuse_shipped(placed: Placed) -> None:
        if placed.origin == "builtin":
            raise ReadOnly(f"{placed.kind} {placed.id!r} is built into crest")
        if placed.origin == "file":
            raise ReadOnly(f"{placed.kind} {placed.id!r} comes from your config files")

    def _find(self, kind: str, item_id: str) -> Placed | None:
        eff = self._merge(self._app())
        return next((p for p in eff.items if p.kind == kind and p.id == item_id), None)

    def _aside(self) -> set[Key]:
        return set(self._merge(self._app()).set_aside)

    def _save(
        self, rows_after: list[AppItem], strict: Key | None = None, before: set[Key] | None = None
    ) -> Effective:
        """Validate the merged config; sync it as a new version. The caller commits.

        The item being saved (`strict`) must be valid, refs included. Items that were already set
        aside never block it, but a write that would newly set one aside is refused (`before` is
        the set aside before the write), so one item cannot quietly break another.
        """
        eff = self._merge(rows_after, strict)
        errors = [i for i in eff.issues if i.severity is Severity.ERROR]
        if eff.bundle is None or errors:
            raise InvalidConfig([_issue(i) for i in errors])
        if before is not None:
            fresh = [i for key, why in eff.set_aside.items() if key not in before for i in why]
            if fresh:
                raise InvalidConfig([_issue(i) for i in fresh])
        warnings = [i for i in eff.issues if i.severity is Severity.WARNING]
        loaded = LoadedConfig(eff.bundle, eff.bundle.canonical_sha256(), warnings)
        sync_config(self.session, loaded, ConfigSource.EDITOR_EXPORT, self.now())
        return eff

    def _check_data(self, kind: str, data: dict[str, Any]) -> None:
        try:
            KINDS[kind].model_validate(data)
        except ValidationError as e:
            raise InvalidConfig(
                [
                    ShapeIssue(
                        item=f"{kind}:{data.get('id', '')}",
                        field="/" + "/".join(str(p) for p in err["loc"]) if err["loc"] else "",
                        message=err["msg"],
                    )
                    for err in e.errors()
                ]
            ) from e

    def create(self, kind: str, data: dict[str, Any]) -> ShapeItem:
        self._writable()
        if kind not in ITEM_KINDS:
            raise Invalid(f"cannot create a {kind}")
        self._check_data(kind, data)
        self._refuse_unauthorable(kind, data)
        item_id = data["id"]
        if (found := self._find(kind, item_id)) is not None:
            built_in = "built-in " if found.origin == "builtin" else ""
            raise Conflict(f"there is already a {built_in}{kind} with the id {item_id!r}")
        before = self._aside()
        rows = self._rows()
        position = 1 + max((r.position for r in rows if r.kind == kind), default=-1)
        row = ConfigItem(kind=kind, id=item_id, position=position, data=data)
        self.session.add(row)
        self.session.flush()
        self._save(self._app(), (kind, item_id), before)
        self.session.commit()
        return self._item(kind, item_id)

    def update(self, kind: str, item_id: str, data: dict[str, Any]) -> ShapeItem:
        self._writable()
        if kind == "crest":
            if self.ctx.crest_origin != "app":
                raise ReadOnly("crest.yaml comes from your config files")
            data = {**data}
            self._check_data("crest", data)
            row = self.session.get(ConfigItem, ("crest", "crest"))
            if row is None:
                row = ConfigItem(kind="crest", id="crest", position=0, data=data)
                self.session.add(row)
            else:
                row.data = data
            self.session.flush()
            self._save(self._app())
            self.session.commit()
            return self._item("crest", "crest")
        if data.get("id") != item_id:
            raise Invalid("the id cannot be changed; make a new one instead")
        self._check_data(kind, data)
        self._refuse_unauthorable(kind, data)
        placed = self._find(kind, item_id)
        if placed is None:
            raise NotFound(f"no {kind} {item_id!r}")
        self._refuse_shipped(placed)
        row = self.session.get(ConfigItem, (kind, item_id))
        assert row is not None
        before = self._aside()
        row.data = data
        self.session.flush()
        self._save(self._app(), (kind, item_id), before)
        self.session.commit()
        return self._item(kind, item_id)

    def delete(self, kind: str, item_id: str) -> None:
        self._writable()
        placed = self._find(kind, item_id)
        if placed is None:
            raise NotFound(f"no {kind} {item_id!r}")
        self._refuse_shipped(placed)
        eff = self._merge(self._app())
        referrers = self._referrers(eff, kind, item_id)
        if referrers:
            raise InUse(f"{kind} {item_id!r} is still used by {', '.join(referrers)}", referrers)
        row = self.session.get(ConfigItem, (kind, item_id))
        assert row is not None
        before = self._aside()
        ref = f"{kind}:{item_id}"
        for link in self._rows():  # a link means nothing without its ends
            if link.kind == LINK_KIND and ref in (link.data.get("from"), link.data.get("to")):
                self.session.delete(link)
        self.session.delete(row)
        self.session.flush()
        self._save(self._app(), None, before)
        self.session.commit()

    # ---- links -----------------------------------------------------------------------------

    def _ends(self, owner: str, target: str) -> tuple[Key, Key, Effective]:
        o, t = _key(owner), _key(target)
        if o[0] not in ITEM_KINDS or t[0] not in ITEM_KINDS or not o[1] or not t[1]:
            raise Invalid("name each end as kind:id, for example swell:bored")
        if (o[0], t[0]) not in LINK_PAIRS:
            raise Invalid(
                f"a {o[0]} cannot take a {t[0]}: join a swell to a break, or a break to a principle"
            )
        eff = self._merge(self._app())
        placed = {(p.kind, p.id) for p in eff.items}
        for kind, item_id in (o, t):
            if (kind, item_id) not in placed:
                raise NotFound(f"no {kind} {item_id!r}")
            if (kind, item_id) in eff.set_aside:
                raise Invalid(f"{kind} {item_id!r} needs a fix first, so it cannot be linked")
        return o, t, eff

    def link(self, owner: str, target: str) -> ShapeItem:
        """Add `target` to `owner`. Written where it can be: the owner's own list when the owner is
        made in the app, else the target's reverse list when that one is, else an app link."""
        self._writable()
        o, t, eff = self._ends(owner, target)
        if target in self._links(eff).get(o, ([], []))[0]:
            raise Conflict(f"{t[0]} {t[1]!r} is already here")
        by = {(p.kind, p.id): p for p in eff.items}
        po, pt = by[o], by[t]
        before = self._aside()
        strict: Key | None = None

        def append(key: Key, name: str, item_id: str) -> None:
            row = self.session.get(ConfigItem, key)
            assert row is not None
            row.data = {**row.data, name: [*row.data.get(name, []), {"id": item_id}]}

        reverse_ok = not (t[0] == "principle" and pt.data.get("scope", "break") == "global")
        if po.origin == "app":
            append(o, LINK_PAIRS[(o[0], t[0])], t[1])
            strict = o
        elif pt.origin == "app" and reverse_ok:
            append(t, REVERSE[(o[0], t[0])], o[1])
            strict = t
        else:
            rows = [r for r in self._rows() if r.kind == LINK_KIND]
            self.session.add(
                ConfigItem(
                    kind=LINK_KIND,
                    id=link_id(owner, target),
                    position=1 + max((r.position for r in rows), default=-1),
                    data={"from": owner, "to": target},
                )
            )
        self.session.flush()
        self._save(self._app(), strict, before)
        self.session.commit()
        return self._item(*o)

    def unlink(self, owner: str, target: str) -> None:
        """Remove a link made in the app. A link written in a config file or built into crest
        stays: `ReadOnly`."""
        self._writable()
        o, t, eff = self._ends(owner, target)
        links = self._links(eff)
        if target not in links.get(o, ([], []))[0]:
            raise NotFound(f"{t[0]} {t[1]!r} is not linked to {o[0]} {o[1]!r}")
        if target not in self._removable(eff, links).get(o, set()):
            raise ReadOnly("this link is in your config files")
        before = self._aside()
        strict: Key | None = None
        for row in self._rows():
            if row.kind == LINK_KIND and (row.data.get("from"), row.data.get("to")) == (
                owner,
                target,
            ):
                self.session.delete(row)

        def drop(key: Key, name: str, item_id: str) -> bool:
            row = self.session.get(ConfigItem, key)
            if row is None or not any(r["id"] == item_id for r in row.data.get(name, [])):
                return False
            row.data = {**row.data, name: [r for r in row.data[name] if r["id"] != item_id]}
            return True

        if drop(o, LINK_PAIRS[(o[0], t[0])], t[1]):
            strict = o
        if drop(t, REVERSE[(o[0], t[0])], o[1]):
            strict = strict or t
        self.session.flush()
        self._save(self._app(), strict, before)
        self.session.commit()

    @staticmethod
    def _referrers(eff: Effective, kind: str, item_id: str) -> list[str]:
        out: list[str] = []
        for p in eff.items:
            for owner, name, target in REFS:
                refs = p.data.get(name, [])
                named = any(r["id"] == item_id for r in refs)
                if p.kind == owner and target == kind and named and f"{p.kind}:{p.id}" not in out:
                    out.append(f"{p.kind}:{p.id}")
        return out

    def reorder(self, kind: str, ids: list[str]) -> None:
        self._writable()
        rows = {r.id: r for r in self._rows() if r.kind == kind}
        if kind not in ITEM_KINDS or set(ids) != set(rows) or len(ids) != len(rows):
            raise Invalid("list every item you made, once each")
        before = self._aside()
        for position, item_id in enumerate(ids):
            rows[item_id].position = position
        self.session.flush()
        self._save(self._app(), None, before)
        self.session.commit()

    def _item(self, kind: str, item_id: str) -> ShapeItem:
        for it in self.overview().items.model_dump().values():
            for entry in it if isinstance(it, list) else [it]:
                if entry["kind"] == kind and entry["id"] == item_id:
                    return ShapeItem(**entry)
        raise NotFound(f"no {kind} {item_id!r}")

    # ---- preview and export ----------------------------------------------------------------

    def preview(self, kind: str, data: dict[str, Any], schema_base: str) -> PreviewOut:
        """The YAML an (unsaved) item would become, and what is wrong with it. Saves nothing."""
        item_id = str(data.get("id", ""))
        issues: list[ShapeIssue] = []
        try:
            KINDS[kind].model_validate(data)
        except ValidationError as e:
            issues = [
                ShapeIssue(
                    item=f"{kind}:{item_id}",
                    field="/" + "/".join(str(p) for p in err["loc"]) if err["loc"] else "",
                    message=err["msg"],
                )
                for err in e.errors()
            ]
        else:
            if kind in ITEM_KINDS:
                app = [a for a in self._app() if not (a.kind == kind and a.id == item_id)]
                existing = self._find(kind, item_id)
                if existing is None or existing.origin == "app":
                    app.append(AppItem(kind, item_id, 10_000, data))
                    eff = self._merge(app, (kind, item_id))
                    issues = [_issue(i) for i in eff.issues if i.where == f"{kind}:{item_id}"]
        eff = self._merge(self._app())
        ranks = [p.id for p in eff.items if p.kind == kind]
        rank = ranks.index(item_id) if item_id in ranks else len(ranks)
        path = "crest.yaml" if kind == "crest" else filename(kind, item_id or "new", rank)
        return PreviewOut(path=path, yaml=to_yaml(kind, data, schema_base), issues=issues)

    def _bundle(self, scope: ExportScope) -> _Export:
        """What an export holds, whether it has a crest.yaml, and how many files already exist.

        Never built-ins that no file replaces (they ship). Scope `app` is only the items made
        here, plus the crest when the app owns it; their file numbers continue after the file
        items of their kind. Links made in the app are folded into an item: the owner's list for
        scope `all`; for scope `app` the target's list when it is made here (no file is replaced),
        else the owner's. A locked owner is then exported whole: a file owner under its own path
        (it replaces that file), a built-in owner as an override file.
        """
        eff = self._merge(self._app())
        if eff.bundle is None:
            raise InvalidConfig([_issue(i) for i in eff.errors])
        by = {(p.kind, p.id): p for p in eff.items}

        def keep(key: Key) -> bool:
            made_here = by[key].origin == "app"
            return made_here if scope == "app" else by[key].origin != "builtin"

        # item -> (field, ids to add) for every link folded into an item
        folded: dict[Key, dict[str, list[str]]] = {}
        for src, dst in eff.bundle.links:
            o, t = _key(src), _key(dst)
            reverse_ok = not (t[0] == "principle" and by[t].data.get("scope", "break") == "global")
            if scope == "app" and by[t].origin == "app" and reverse_ok:
                key, name, item_id = t, REVERSE[(o[0], t[0])], o[1]
            else:
                key, name, item_id = o, LINK_PAIRS[(o[0], t[0])], t[1]
            folded.setdefault(key, {}).setdefault(name, []).append(item_id)

        def build[T: (cfg.Swell, cfg.Break, cfg.Principle)](kind: str, items: list[T]) -> list[T]:
            out: list[T] = []
            for it in items:
                key = (kind, it.id)
                if not (keep(key) or key in folded):
                    continue
                extra = {
                    name: [*getattr(it, name), *(Ref(id=i) for i in ids)]
                    for name, ids in folded.get(key, {}).items()
                }
                out.append(it.model_copy(update=extra) if extra else it)
            return out

        b = eff.bundle
        bundle = ConfigBundle(
            crest=b.crest,
            swells=build("swell", b.swells),
            breaks=build("break", b.breaks),
            principles=build("principle", b.principles),
        )
        offsets: dict[str, int] = {}
        paths: dict[Key, str] = {}
        if scope == "app":
            offsets = {
                k: sum(1 for p in eff.items if p.kind == k and p.origin == "file")
                for k in ITEM_KINDS
            }
            paths = {
                key: self.ctx.file_paths[key]
                for key in folded
                if by[key].origin == "file" and key in self.ctx.file_paths
            }
        with_crest = scope == "all" or eff.crest_origin == "app"
        return _Export(bundle, with_crest, offsets, paths, sorted(paths.values()))

    def _export_files(self, scope: ExportScope, schema_base: str) -> dict[str, str]:
        x = self._bundle(scope)
        return export_files(
            x.bundle, schema_base, with_crest=x.with_crest, offsets=x.offsets, paths=x.paths
        )

    def export(self, schema_base: str, zip_url: str, scope: ExportScope = "all") -> ExportOut:
        files = self._export_files(scope, schema_base)
        return ExportOut(
            mode=self.ctx.mode,
            scope=scope,
            files=[ExportFile(path=p, yaml=y) for p, y in files.items()],
            zip_url=zip_url,
            directions=[
                *build_directions(self._probe(), scope),
                *(
                    f"This replaces {path}: it is your file with the links you added."
                    for path in self._bundle(scope).replaced
                ),
            ],
        )

    def export_zip(self, schema_base: str, scope: ExportScope = "all") -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
            for path, text in self._export_files(scope, schema_base).items():
                z.writestr(path, text)
        return buf.getvalue()
