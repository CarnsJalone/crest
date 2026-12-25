from fastapi import APIRouter, Request, Response, status

from crest.api.v1.deps import Support
from crest.schemas.support.contact_in import ContactIn
from crest.schemas.support.contact_out import ContactOut
from crest.schemas.support.contact_update import ContactUpdate
from crest.schemas.support.deployment_out import DeploymentOut
from crest.schemas.support.support_out import SupportOut
from crest.schemas.support.support_update import SupportUpdate
from crest.services.deployment import deployment_type

router = APIRouter(tags=["support"])  # members


@router.get("/support", response_model=SupportOut)
def support(svc: Support) -> SupportOut:
    """The signed-in person's Support settings and trusted contacts."""
    return svc.get()


@router.patch("/support", response_model=SupportOut)
def update_support(data: SupportUpdate, svc: Support) -> SupportOut:
    return svc.update(data)


@router.post("/support/contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def add_contact(data: ContactIn, svc: Support) -> ContactOut:
    return svc.add(data)


@router.patch("/support/contacts/{contact_id}", response_model=ContactOut)
def change_contact(contact_id: str, data: ContactUpdate, svc: Support) -> ContactOut:
    return svc.change(contact_id, data)


@router.delete("/support/contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_contact(contact_id: str, svc: Support) -> Response:
    svc.remove(contact_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/deployment", response_model=DeploymentOut)
def deployment(request: Request) -> DeploymentOut:
    return DeploymentOut(type=deployment_type(request.app.state.settings))
