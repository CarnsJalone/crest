from fastapi import APIRouter, Response, status

from crest.api.v1.deps import Integrations
from crest.schemas.integrations import (
    IntegrationCreate,
    IntegrationOut,
    IntegrationUpdate,
    KindOut,
    TestOut,
)

router = APIRouter(tags=["integrations"])


@router.get("/integrations/catalog", response_model=list[KindOut])
def catalog(svc: Integrations) -> list[KindOut]:
    """The kinds you can add, with the JSON Schema of each one's settings."""
    return svc.catalog()


@router.get("/integrations", response_model=list[IntegrationOut])
def list_integrations(svc: Integrations, category: str | None = None) -> list[IntegrationOut]:
    """Secrets are shown as `********`."""
    return svc.items(category)


@router.post("/integrations", response_model=IntegrationOut, status_code=status.HTTP_201_CREATED)
def create_integration(data: IntegrationCreate, svc: Integrations) -> IntegrationOut:
    return svc.create(data)


@router.get("/integrations/{integration_id}", response_model=IntegrationOut)
def get_integration(integration_id: str, svc: Integrations) -> IntegrationOut:
    return svc.get(integration_id)


@router.patch("/integrations/{integration_id}", response_model=IntegrationOut)
def update_integration(
    integration_id: str, data: IntegrationUpdate, svc: Integrations
) -> IntegrationOut:
    """A secret sent back as `********`, or left out, keeps what is saved."""
    return svc.update(integration_id, data)


@router.delete("/integrations/{integration_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_integration(integration_id: str, svc: Integrations) -> Response:
    svc.delete(integration_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/integrations/{integration_id}/test", response_model=TestOut)
def test_integration(integration_id: str, svc: Integrations) -> TestOut:
    """Send a neutral test message. A failure comes back as `ok: false`, not as an error."""
    return svc.test(integration_id)
