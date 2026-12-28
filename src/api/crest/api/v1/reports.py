"""The Reports pages: one route per tab, and the two choices they offer."""

from fastapi import APIRouter

from crest.api.v1.deps import Reports
from crest.schemas.reports.days_out import DaysOut
from crest.schemas.reports.helps_out import HelpsOut
from crest.schemas.reports.overview_out import OverviewOut
from crest.schemas.reports.patterns_out import PatternsOut
from crest.schemas.reports.report_settings_out import ReportSettingsOut
from crest.schemas.reports.report_settings_update import ReportSettingsUpdate

router = APIRouter(prefix="/reports", tags=["reports"])  # members


@router.get("/overview", response_model=OverviewOut)
def overview(svc: Reports) -> OverviewOut:
    return svc.overview()


@router.get("/days", response_model=DaysOut)
def days(svc: Reports) -> DaysOut:
    """Day by day: up to 53 weeks of waves ridden and slips."""
    return svc.days()


@router.get("/helps", response_model=HelpsOut)
def helps(svc: Reports) -> HelpsOut:
    return svc.helps()


@router.get("/patterns", response_model=PatternsOut)
def patterns(svc: Reports) -> PatternsOut:
    return svc.patterns()


@router.get("/settings", response_model=ReportSettingsOut)
def report_settings(svc: Reports) -> ReportSettingsOut:
    return svc.settings()


@router.patch("/settings", response_model=ReportSettingsOut)
def update_report_settings(data: ReportSettingsUpdate, svc: Reports) -> ReportSettingsOut:
    return svc.update_settings(data)
