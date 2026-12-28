"""Importing this package registers every table on Base.metadata (needed by autogenerate).

It only imports the model modules; it defines and re-exports nothing. Import each class from its own
module, e.g. `from crest.models.urge_session import UrgeSession`.
"""

from crest.models import (
    auth_flow,  # noqa: F401
    auth_session,  # noqa: F401
    auth_settings,  # noqa: F401
    break_,  # noqa: F401
    break_principle,  # noqa: F401
    break_run,  # noqa: F401
    check_back,  # noqa: F401
    config_item,  # noqa: F401
    config_version,  # noqa: F401
    event_type,  # noqa: F401
    greeting,  # noqa: F401
    integration,  # noqa: F401
    next_time_note,  # noqa: F401
    notification_delivery,  # noqa: F401
    principle,  # noqa: F401
    profile,  # noqa: F401
    push_subscription,  # noqa: F401
    report_settings,  # noqa: F401
    session_event,  # noqa: F401
    slip,  # noqa: F401
    support_settings,  # noqa: F401
    swell,  # noqa: F401
    swell_break,  # noqa: F401
    trusted_contact,  # noqa: F401
    urge_session,  # noqa: F401
    user,  # noqa: F401
    user_identity,  # noqa: F401
    vapid_key,  # noqa: F401
    wave_plan,  # noqa: F401
)
