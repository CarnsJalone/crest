from fastapi import APIRouter, Request, Response, status

from crest.api.v1.deps import Push
from crest.schemas.integrations import TestOut
from crest.schemas.push import PushConfigOut, PushSubscribeIn, PushSubscriptionOut

router = APIRouter(tags=["push"])


@router.get("/push/config", response_model=PushConfigOut)
def push_config(svc: Push) -> PushConfigOut:
    """Whether browser notifications can be turned on, and the key a browser needs to subscribe."""
    return svc.config()


@router.get("/push/subscriptions", response_model=list[PushSubscriptionOut])
def list_subscriptions(svc: Push) -> list[PushSubscriptionOut]:
    return svc.items()


@router.post(
    "/push/subscriptions", response_model=PushSubscriptionOut, status_code=status.HTTP_201_CREATED
)
def subscribe(data: PushSubscribeIn, request: Request, svc: Push) -> PushSubscriptionOut:
    """Add this browser, or refresh it (the same address is the same browser)."""
    return svc.subscribe(data, request.headers.get("user-agent"))


@router.delete("/push/subscriptions/{sub_id}", status_code=status.HTTP_204_NO_CONTENT)
def unsubscribe(sub_id: str, svc: Push) -> Response:
    svc.delete(sub_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/push/subscriptions/{sub_id}/test", response_model=TestOut)
def test_subscription(sub_id: str, request: Request, svc: Push) -> TestOut:
    """Send a neutral test. A failure comes back as `ok: false`, not as an error."""
    return svc.test(sub_id, request.app.state.settings.public_url or request.headers.get("origin"))
