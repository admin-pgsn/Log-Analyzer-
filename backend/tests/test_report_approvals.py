"""Report approvals of CDR and Case reports (owner request 2026-12-22): the same rules as IPDR reports.

A case report (and a CDR report) is requested when it is made, waits for approval, and only then can it be downloaded; the
Report approvals page lists it as CASE REPORT (or CDR REPORT) with its file name. All data is fictional.
"""

from contextlib import contextmanager
from types import SimpleNamespace

import pytest
from cm_support import create_case
from fastapi.testclient import TestClient

from app.cdr_host.session import COOKIE_NAME, make_session
from app.core.config import get_settings

PURPOSE = "Fictional: progress report for the supervisor's review."


def team(cm_client):
    supervisor = cm_client("sup.ra", "supervisor")
    lead = cm_client("inv.ra")
    created = create_case(supervisor, lead_investigator_id=str(lead.user.id), supervisor_id=str(supervisor.user.id))
    return SimpleNamespace(supervisor=supervisor, lead=lead, case_id=created["case_id"], case=created["display_id"])


def generate(client, case_id, status=201):
    response = client.post(f"/api/v1/cases/{case_id}/reports", json={"purpose": PURPOSE})
    assert response.status_code == status, response.text
    return response.json()


def request_of(client, report, status="pending"):
    rows = client.get(f"/api/v1/report-approvals?status={status}").json()
    found = [r for r in rows if r["file_name"] == report["file_name"]]
    assert len(found) == 1, rows
    return found[0]


def test_a_case_report_waits_for_approval_and_is_then_downloaded_as_a_case_report(cm_client):
    t = team(cm_client)
    report = generate(t.lead, t.case_id)["report"]
    assert report["approval_status"] == "pending"
    assert report["file_name"] == f"{t.case}-CASE-REPORT-0001-v1.pdf"

    # Not downloadable while it waits, neither in the case nor on the Report approvals page.
    refused = t.lead.post(f"/api/v1/reports/{report['id']}/download-link")
    assert refused.status_code == 403 and "waiting for approval" in refused.json()["detail"]
    mine = request_of(t.lead, report)
    assert (mine["label"], mine["module"], mine["can_decide"], mine["can_download"]) == ("CASE REPORT", "case", False, False)
    assert t.lead.get(f"/api/v1/report-approvals/{mine['id']}/file").status_code == 403
    assert t.lead.post(f"/api/v1/report-approvals/{mine['id']}/approve", json={}).status_code == 403  # not their own

    # The case's supervisor sees it waiting, opens it for review and approves it.
    waiting = request_of(t.supervisor, report)
    assert waiting["can_decide"] is True and waiting["justification"] == PURPOSE
    assert t.supervisor.get(f"/api/v1/report-approvals/{waiting['id']}/review").status_code == 200
    assert t.supervisor.post(f"/api/v1/report-approvals/{waiting['id']}/approve", json={}).json()["approval_status"] == "approved"

    # Now it downloads, here and in the case, under its name.
    approved = request_of(t.lead, report, "approved")
    assert approved["can_download"] is True and approved["decided_by"] == "sup.ra"
    file = t.lead.get(f"/api/v1/report-approvals/{approved['id']}/file")
    assert file.status_code == 200 and file.content.startswith(b"%PDF")
    assert f"{t.case}-CASE-REPORT-0001-v1.pdf" in file.headers["content-disposition"]
    link = t.lead.post(f"/api/v1/reports/{report['id']}/download-link")
    assert link.status_code == 200 and t.lead.get(link.json()["url"]).status_code == 200
    listed = t.lead.get(f"/api/v1/cases/{t.case_id}/reports").json()["reports"]
    assert listed[0]["approval_status"] == "approved"


def test_a_rejected_report_is_fixed_and_sent_again_and_a_deleted_one_is_not_downloaded(cm_client):
    t = team(cm_client)
    report = generate(t.lead, t.case_id)["report"]
    request = request_of(t.supervisor, report)
    assert t.supervisor.post(f"/api/v1/report-approvals/{request['id']}/reject", json={"reason": "no"}).status_code == 422
    assert t.supervisor.post(f"/api/v1/report-approvals/{request['id']}/reject", json={"reason": "Wrong period (fictional)"}).status_code == 200
    rejected = request_of(t.lead, report, "rejected")
    assert rejected["can_resubmit"] is True and rejected["decision_reason"] == "Wrong period (fictional)"
    assert t.lead.post(f"/api/v1/reports/{report['id']}/download-link").status_code == 403
    assert t.lead.post(f"/api/v1/report-approvals/{request['id']}/resubmit", json={"note": "Period checked again"}).status_code == 200
    assert request_of(t.supervisor, report)["resubmit_note"] == "Period checked again"

    # Only the person who asked (or a super admin) deletes it; then it is gone from the lists and cannot be downloaded.
    assert t.supervisor.post(f"/api/v1/report-approvals/{request['id']}/delete", json={"reason": "Not needed now"}).status_code == 403
    assert t.lead.post(f"/api/v1/report-approvals/{request['id']}/delete", json={"reason": "Not needed now"}).status_code == 200
    assert t.lead.get("/api/v1/report-approvals?mine=true").json() == []
    assert t.lead.post(f"/api/v1/reports/{report['id']}/download-link").status_code == 403


def test_the_same_roles_as_for_ipdr_reports(cm_client):
    t = team(cm_client)
    analyst = cm_client("analyst.ra", "analyst")
    from cm_support import add_member

    add_member(t.lead, t.case_id, analyst.user, "analyst")
    refused = generate(analyst, t.case_id, status=403)  # analysts and viewers download approved reports, they don't create them
    assert "cannot create" in refused["detail"]
    # A supervisor's report is approved by a super admin, not by themselves; a super admin's is approved on the spot.
    own = generate(t.supervisor, t.case_id)["report"]
    assert own["approval_status"] == "pending"
    assert request_of(t.supervisor, own)["can_decide"] is False
    admin = cm_client("admin.ra", "super_admin", "confidential")
    assert admin.post(f"/api/v1/report-approvals/{request_of(admin, own)['id']}/approve", json={}).status_code == 200
    assert generate(admin, t.case_id)["report"]["approval_status"] == "approved"
    # An investigator's approved report: everyone who can open the case may download it; the analyst too.
    report = generate(t.lead, t.case_id)["report"]
    t.supervisor.post(f"/api/v1/report-approvals/{request_of(t.supervisor, report)['id']}/approve", json={})
    assert request_of(analyst, report, "approved")["can_download"] is True


# ---------------------------------------------------------------- CDR analysis report (the route; no CDR database)


D2 = "/api/cdr/proxy/d2"


@pytest.fixture
def cdr(monkeypatch):
    from app.cdr.api.routes import report as route
    from app.cdr.db.connections import get_db
    from app.cdr.main import analytics_config
    from app.main import app

    registered = []
    mounted = next(r.app for r in app.routes if getattr(r, "path", None) == D2)
    mounted.dependency_overrides[get_db] = lambda: object()
    monkeypatch.setattr(route.analysis_report_service, "build", lambda *a, **k: {"audit": {"listed": 0},
                                                                                  "frequency": {"totals": {"total_records": 7}}})
    monkeypatch.setattr(route.analysis_report_service, "render", lambda report, fmt: b"%PDF-1.7 fictional")
    monkeypatch.setattr(route.audit_service, "next_report_number", lambda conn, case: 3)
    monkeypatch.setattr(route.audit_service, "record", lambda *a, **k: None)

    @contextmanager
    def session():
        yield SimpleNamespace(commit=lambda: None)

    monkeypatch.setattr(route, "SessionLocal", session)
    monkeypatch.setattr(route.approvals, "register", lambda s, **kw: registered.append(kw) or
                        {"approval_id": "a1", "approval_status": "pending", "file_name": kw["name"]})
    monkeypatch.setattr(route.approvals, "notify_requested", lambda *a, **k: None)
    analytics_config.get_settings.cache_clear()
    # Without the application's start-up (no CDR provisioning against the test database): only the route is tested.
    yield TestClient(app, raise_server_exceptions=False), registered
    mounted.dependency_overrides.clear()
    analytics_config.get_settings.cache_clear()


def _open(client, role):
    client.cookies.set(COOKIE_NAME, make_session(get_settings(), username="meera", role=role, case_id="CASE-001")[0])


def test_a_cdr_analysis_report_is_requested_and_kept_for_approval_not_downloaded(cdr):
    client, registered = cdr
    _open(client, "investigator")
    direct = client.get(f"{D2}/analytics/report", params={"case_id": "CASE-001", "format": "pdf"})
    assert direct.status_code == 403 and "Report approvals" in direct.json()["detail"]
    short = client.post(f"{D2}/analytics/report", params={"case_id": "CASE-001"}, json={"justification": "short"})
    assert short.status_code == 422
    made = client.post(f"{D2}/analytics/report", params={"case_id": "CASE-001", "format": "pdf"},
                       json={"justification": "For the weekly review (fictional)"})
    assert made.status_code == 201, made.text
    assert made.json()["file_name"] == "CASE-001-CDR-REPORT-0003-v1.pdf" and made.json()["approval_status"] == "pending"
    kept = registered[-1]
    assert kept["content"] == b"%PDF-1.7 fictional" and kept["role"] == "investigator" and kept["user"] == "meera"
    assert kept["justification"] == "For the weekly review (fictional)" and kept["row_count"] == 7

    _open(client, "analyst")  # as for IPDR: an analyst downloads approved reports, but does not create them
    refused = client.post(f"{D2}/analytics/report", params={"case_id": "CASE-001"}, json={"justification": "For the weekly review"})
    assert refused.status_code == 403 and len(registered) == 1


def test_the_cdr_analysis_exports_list_shows_old_and_requested_reports_with_their_approval(cdr, monkeypatch):
    import datetime as dt

    from app.cdr.api.routes import report as route

    client, _ = cdr
    _open(client, "investigator")
    at = lambda day: dt.datetime(2026, 12, day, 6, 0, tzinfo=dt.UTC)  # noqa: E731
    monkeypatch.setattr(route.audit_service, "report_exports", lambda conn, case: [
        {"occurred_at": at(22), "analyst_id": "krishna", "parameters": {"format": "pdf", "file_name": "new.pdf"}},
        {"occurred_at": at(4), "analyst_id": "hari", "parameters": {"format": "xlsx", "file_name": "old.xlsx"}},
    ])
    monkeypatch.setattr(route.approvals, "history", lambda session, kind, case: {
        "new.pdf": {"ref_id": None, "format": "pdf", "created_by": "krishna", "created_at": at(22).isoformat(),
                    "approval_status": "rejected", "decided_by": "admin", "decision_reason": "Wrong period"}})
    rows = client.get(f"{D2}/analytics/reports", params={"case_id": "CASE-001"}).json()
    assert [(r["created_by"], r["format"], r["approval_status"], r["decided_by"]) for r in rows] == [
        ("krishna", "pdf", "rejected", "admin"), ("hari", "xlsx", "approved", None)]  # made before approvals: approved, as for IPDR
