from typing import Annotated, Any

from fastapi import APIRouter, Body, Depends, Query, Request, Response

from crest.api.v1.deps import Db
from crest.schemas.shape import (
    ExportOut,
    ExportScope,
    ItemKind,
    Kind,
    LinkIn,
    OrderIn,
    PreviewIn,
    PreviewOut,
    ShapeItem,
    ShapeOverview,
)
from crest.services.shape import ShapeService

router = APIRouter(tags=["shape"])
CREATED = 201


def shape_service(db: Db, request: Request) -> ShapeService:
    return ShapeService(db, request.app.state.boot.shape, request.app.state.clock)


Shape = Annotated[ShapeService, Depends(shape_service)]
Data = Annotated[dict[str, Any], Body()]


def _base(request: Request) -> str:
    return str(request.base_url).rstrip("/")


@router.get("/shape", response_model=ShapeOverview)
def overview(svc: Shape) -> ShapeOverview:
    """Everything, with where it came from. Items from the config files are read-only."""
    return svc.overview()


@router.post("/shape/preview", response_model=PreviewOut)
def preview(body: PreviewIn, svc: Shape, request: Request) -> PreviewOut:
    """The YAML an unsaved item would become, plus its problems. Saves nothing."""
    return svc.preview(body.kind, body.data, _base(request))


@router.get("/shape/export", response_model=ExportOut)
def export(svc: Shape, request: Request, scope: ExportScope = "all") -> ExportOut:
    """The files plus step-by-step directions for putting them in place. `scope=app` holds only
    what was made in the app."""
    query = "?scope=app" if scope == "app" else ""
    return svc.export(_base(request), f"{_base(request)}/api/v1/shape/export.zip{query}", scope)


@router.get("/shape/export.zip")
def export_zip(svc: Shape, request: Request, scope: ExportScope = "all") -> Response:
    return Response(
        svc.export_zip(_base(request), scope),
        media_type="application/zip",
        headers={"Content-Disposition": 'attachment; filename="crest-config.zip"'},
    )


@router.post("/shape/links", response_model=ShapeItem, status_code=CREATED)
def link(body: LinkIn, svc: Shape) -> ShapeItem:
    """Join two items (`swell:<id>` takes `break:<id>`, `break:<id>` takes `principle:<id>`). The
    link is written where it can be, so a swell or break from your files stays as it is."""
    return svc.link(body.from_, body.to)


@router.delete("/shape/links", status_code=204)
def unlink(
    svc: Shape,
    from_: Annotated[str, Query(alias="from")],
    to: Annotated[str, Query()],
) -> Response:
    """Remove a link made in the app. One written in your config files is `read_only`."""
    svc.unlink(from_, to)
    return Response(status_code=204)


@router.post("/shape/{kind}/order", status_code=204)
def reorder(kind: ItemKind, body: OrderIn, svc: Shape) -> Response:
    svc.reorder(kind, body.ids)
    return Response(status_code=204)


@router.post("/shape/{kind}", response_model=ShapeItem, status_code=CREATED)
def create(kind: ItemKind, data: Data, svc: Shape) -> ShapeItem:
    return svc.create(kind, data)


@router.put("/shape/{kind}/{item_id}", response_model=ShapeItem)
def update(kind: Kind, item_id: str, data: Data, svc: Shape) -> ShapeItem:
    return svc.update(kind, item_id, data)


@router.delete("/shape/{kind}/{item_id}", status_code=204)
def delete(kind: ItemKind, item_id: str, svc: Shape) -> Response:
    svc.delete(kind, item_id)
    return Response(status_code=204)
