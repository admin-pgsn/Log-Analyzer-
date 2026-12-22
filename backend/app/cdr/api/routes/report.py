"""Analysis report download: PDF or XLSX with the audit trail (Requirement 12)."""

import hashlib
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from app.cdr.api.deps import Window, time_window
from app.cdr.core.analytics_config import get_settings
from app.cdr.db.connections import get_db
from app.cdr.repositories.cdr_repository import CdrFilters
from app.cdr.security.analyst_auth import CaseScope, case_scope
from app.cdr.services import analysis_report_service, audit_service
from app.cdr.services.audit_service import AuditActions
from app.cdr.utils.msisdn import require_canonical
from app.db.session import SessionLocal
from app.ipdr.exports import approval as approval_rules
from app.report_approvals import service as approvals

router = APIRouter(prefix="/analytics", tags=["Analytics"])

MEDIA = {"pdf": "application/pdf",
         "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}


class ReportJustification(BaseModel):
    justification: str = Field(min_length=10, max_length=2000)


def _kh_role(request: Request) -> str | None:
    """The Knight Hawk role of the CDR session; None outside one (no approval rules apply, as for IPDR)."""
    return (getattr(request.state, "cdr_claims", None) or {}).get("role") or None


@router.get("/report", summary="Download an analysis report (PDF or XLSX) with the audit trail (Requirement 12)")
def analysis_report(
    request: Request,
    format: Literal["pdf", "xlsx"] = Query("pdf"),
    number: str | None = Query(None, max_length=40, description="Limit the report to one number; empty = whole case"),
    title: str | None = Query(None, max_length=200),
    scope: CaseScope = Depends(case_scope),
    window: Window = Depends(time_window),
    conn=Depends(get_db),
):
    if _kh_role(request) is not None:  # report approvals (2026-12-22): a Knight Hawk user asks for it (POST) and waits for approval
        raise HTTPException(403, "CDR reports are approved before they are downloaded: request the report, then download it "
                                 "from Report approvals once it is approved.")
    content, name, sha, _rows = _make(request, format, number, title, scope, window, conn)
    return Response(content=content, media_type=MEDIA[format], headers={
        "Content-Disposition": f'attachment; filename="{name}"', "X-Report-SHA256": sha, "Cache-Control": "no-store"})


@router.post("/report", status_code=201, summary="Request an analysis report: it waits for approval on the Report approvals page")
def request_analysis_report(
    body: ReportJustification,
    request: Request,
    format: Literal["pdf", "xlsx"] = Query("pdf"),
    number: str | None = Query(None, max_length=40, description="Limit the report to one number; empty = whole case"),
    title: str | None = Query(None, max_length=200),
    scope: CaseScope = Depends(case_scope),
    window: Window = Depends(time_window),
    conn=Depends(get_db),
):
    """The report is made now (so it shows the case as it stands) and kept with the request until it is approved. Same rules
    as IPDR reports: an analyst or viewer cannot request one; a super admin's report is approved on the spot."""
    role = _kh_role(request)
    if role is None:
        raise HTTPException(403, "Open CDR Analysis from Knight Hawk to request a report.")
    if not approval_rules.may_request(role):
        raise HTTPException(403, "Your role can download approved reports but cannot create them.")
    why = body.justification.strip()
    if len(why) < 10:
        raise HTTPException(422, "Say why the report is needed (at least 10 characters): the approver sees it.")
    content, name, sha, rows = _make(request, format, number, title, scope, window, conn)
    with SessionLocal() as session:
        made = approvals.register(session, kind=approvals.CDR_ANALYSIS, case_ref=scope.case_id, ref_id=None, fmt=format,
                                  media_type=MEDIA[format], sha256=sha, size_bytes=len(content), justification=why,
                                  user=scope.analyst.analyst_id, role=role, content=content, row_count=rows, name=name)
        session.commit()
    if made["approval_status"] == "pending":
        approvals.notify_requested(scope.case_id, scope.analyst.analyst_id, role, made["approval_id"],
                                   approvals.LABEL[approvals.CDR_ANALYSIS])
    return {**made, "sha256": sha, "size_bytes": len(content)}


@router.get("/reports", summary="The case's analysis reports: when, by whom, format and approval (the Exports list)")
def analysis_reports(scope: CaseScope = Depends(case_scope), conn=Depends(get_db)) -> list[dict]:
    """Every analysis report of the case, newest first: the ones recorded in the audit trail (made before approvals count as
    approved, as for IPDR) with the approval of those that were requested."""
    with SessionLocal() as session:
        requested = approvals.history(session, approvals.CDR_ANALYSIS, scope.case_id)
    out = []
    for e in audit_service.report_exports(conn, scope.case_id):
        p = e["parameters"]
        name = p.get("file_name")
        r = requested.pop(name, None) if name else None
        out.append({"created_at": e["occurred_at"].isoformat() if e["occurred_at"] else None, "created_by": e["analyst_id"],
                    "format": p.get("format"), "file_name": name,
                    "approval_status": r["approval_status"] if r else "approved",
                    "decided_by": r["decided_by"] if r else None, "decision_reason": r["decision_reason"] if r else None})
    for name, r in requested.items():  # requested, but not (or no longer) in the audit page read above
        out.append({"created_at": r["created_at"], "created_by": r["created_by"], "format": r["format"], "file_name": name,
                    "approval_status": r["approval_status"], "decided_by": r["decided_by"], "decision_reason": r["decision_reason"]})
    out = [o for o in out if o["approval_status"] != "deleted"]
    out.sort(key=lambda o: o["created_at"] or "", reverse=True)
    return out


def _make(request: Request, format: str, number, title, scope: CaseScope, window: Window, conn):
    """Build the report, record it in the CDR audit trail (with its hash) and return (content, file name, sha256, records)."""
    settings = get_settings()
    focus = require_canonical(number, "The number") if number else None
    f = CdrFilters(case_id=scope.case_id, start=window.start, end=window.end)
    report = analysis_report_service.build(conn, scope.analyst, f, focus, settings, settings.max_supporting_ids, title=title)
    content = analysis_report_service.render(report, format)
    sha = hashlib.sha256(content).hexdigest()
    name = approvals.file_name(scope.case_id, approvals.CDR_ANALYSIS, audit_service.next_report_number(conn, scope.case_id), format)
    # Written AFTER the content exists: the audit row carries the file's hash, so a copy can be verified later.
    audit_service.record(
        conn, scope.analyst, case_id=scope.case_id, action_type=AuditActions.REPORT_EXPORT, resource=request.url.path,
        parameters={"format": format, "number": focus, "sha256": sha, "file_name": name, "size_bytes": len(content),
                    "audit_events_listed": report["audit"]["listed"], **window.as_dict()},
        result_count=report["frequency"]["totals"]["total_records"],
    )
    return content, name, sha, report["frequency"]["totals"]["total_records"]
