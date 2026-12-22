"""Approval of CDR and Case Management reports (owner request 2026-12-22): the same rules as IPDR reports.

A report is *requested* when it is created, then *approved* or *rejected* before it can be downloaded. Who may request, decide,
see and download is decided by app/ipdr/exports/approval.py, exactly as for IPDR. The status of a request is its latest event
(``report_approval_events``); a report with no request (made before this rule, or by a caller without a Knight Hawk role) counts
as approved.

* Case reports and CDR location reports stay where their module keeps them; ``ref_id`` points at them, and their own download
  routes ask ``require_released`` before sending them.
* A CDR analysis report is made on the fly (CDR does not keep it), so its file is kept here (``content``) until approved.

Report names (what the Report approvals page shows and what the file is saved as): IPDR REPORT, CDR REPORT, CASE REPORT.
"""
from __future__ import annotations

import hashlib
import hmac
import logging
import uuid

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.core.report_names import report_file_name
from app.ipdr.exports import approval as A

log = logging.getLogger(__name__)

CDR_ANALYSIS, CDR_LOCATION, CASE_REPORT, EVIDENCE_REGISTER = "cdr_analysis", "cdr_location", "case_report", "evidence_register"
MODULE = {CDR_ANALYSIS: "cdr", CDR_LOCATION: "cdr", CASE_REPORT: "case", EVIDENCE_REGISTER: "case"}
# What the page shows in the Report column, and the word in the file name.
LABEL = {CDR_ANALYSIS: "CDR REPORT", CDR_LOCATION: "CDR REPORT", CASE_REPORT: "CASE REPORT", EVIDENCE_REGISTER: "CASE REPORT"}
NAME_KIND = {CDR_ANALYSIS: "CDR-REPORT", CDR_LOCATION: "CDR-LOCATION-REPORT", CASE_REPORT: "CASE-REPORT",
             EVIDENCE_REGISTER: "CASE-REPORT-EVIDENCE-REGISTER"}
SUBTITLE = {CDR_ANALYSIS: "Analysis", CDR_LOCATION: "Location", CASE_REPORT: "Case report", EVIDENCE_REGISTER: "Evidence register"}
WAITING_MESSAGE = "This report is waiting for approval: once it is approved, download it from Report approvals."


def file_name(case_ref: str, kind: str, number: int, ext: str) -> str:
    return report_file_name(case_ref, NAME_KIND[kind], number, ext=ext)


def next_number(session: Session, case_ref: str, kind: str) -> int:
    return int(session.execute(text("SELECT count(*) FROM report_approvals WHERE case_ref = :c AND report_kind = :k"),
                               {"c": case_ref, "k": kind}).scalar() or 0) + 1


def add_event(session: Session, approval_id, event: str, user: str | None, role: str | None, reason: str | None) -> None:
    session.execute(text("INSERT INTO report_approval_events (approval_id, event, kh_user, kh_role, reason) "
                         "VALUES (:a, :e, :u, :r, :why)"), {"a": approval_id, "e": event, "u": user, "r": role, "why": reason})


def register(session: Session, *, kind: str, case_ref: str, ref_id: str | None, fmt: str, media_type: str, sha256: str,
             size_bytes: int, justification: str, user: str, role: str | None, content: bytes | None = None,
             row_count: int | None = None, name: str | None = None) -> dict:
    """Record a new report request (the caller commits). A super admin's report is approved on the spot. Returns
    ``{"approval_id", "approval_status", "file_name"}``. Not called for a caller without a Knight Hawk role."""
    if not A.may_request(role):
        raise HTTPException(403, "your role can download approved reports but cannot request them")
    approval_id = uuid.uuid4()
    name = name or file_name(case_ref, kind, next_number(session, case_ref, kind), fmt)
    session.execute(text(
        "INSERT INTO report_approvals (id, module, report_kind, case_ref, ref_id, file_name, format, media_type, content, sha256, "
        "size_bytes, row_count, justification, requested_by, requested_role) VALUES (:id, :m, :k, :c, :ref, :n, :f, :mt, :b, :sha, "
        ":size, :rows, :why, :u, :r)"),
        {"id": approval_id, "m": MODULE[kind], "k": kind, "c": case_ref, "ref": ref_id, "n": name, "f": fmt, "mt": media_type,
         "b": content, "sha": sha256, "size": size_bytes, "rows": row_count, "why": justification, "u": user, "r": role})
    add_event(session, approval_id, "requested", user, role, None)
    status = A.PENDING
    if role == A.SUPER_ADMIN:
        add_event(session, approval_id, "approved", user, role, "approved on the spot (super admin)")
        status = A.APPROVED
    return {"approval_id": str(approval_id), "approval_status": status, "file_name": name}


def info(session: Session, ids) -> dict:
    """Per request: its status and the people behind it, folded from the events (as IPDR's _approval_info)."""
    ids = list(ids)
    out = {str(i): {"status": A.APPROVED, "requested_by": None, "requested_role": None, "decided_by": None, "decided_role": None,
                    "decided_at": None, "decision_reason": None, "note": None} for i in ids}
    if not ids:
        return out
    rows = session.execute(text("SELECT approval_id, event, kh_user, kh_role, reason, created_at FROM report_approval_events "
                                "WHERE approval_id = ANY(:ids) ORDER BY id"), {"ids": ids}).all()
    for e in rows:
        d = out[str(e.approval_id)]
        d["status"] = A.status_of(e.event)
        if e.event == "requested":
            d["requested_by"], d["requested_role"] = e.kh_user, e.kh_role
        elif e.event == "resubmitted":
            d["note"] = e.reason
        elif e.event in ("approved", "rejected"):
            d["decided_by"], d["decided_role"], d["decision_reason"] = e.kh_user, e.kh_role, e.reason
            d["decided_at"] = e.created_at.isoformat() if e.created_at else None
    return out


def request_for(session: Session, kind: str | tuple, ref_id: str):
    """The request that stands for this stored report (or None: made before approvals, counts as approved)."""
    kinds = list(kind) if isinstance(kind, tuple) else [kind]
    return session.execute(text("SELECT id, case_ref, file_name, deleted_at FROM report_approvals WHERE report_kind = ANY(:k) "
                                "AND ref_id = :r ORDER BY created_at DESC LIMIT 1"), {"k": kinds, "r": str(ref_id)}).first()


def status_of_ref(session: Session, kind, ref_id: str) -> str | None:
    """approved / pending / rejected / deleted, or None when the report has no request (made before approvals)."""
    row = request_for(session, kind, ref_id)
    if row is None:
        return None
    return "deleted" if row.deleted_at is not None else info(session, [row.id])[str(row.id)]["status"]


def require_released(session: Session, kind, ref_id: str, role: str | None) -> None:
    """Raise 403 unless the report may be downloaded now by a person of this role: approved, and their role may have it.
    A caller without a Knight Hawk role (development, tests of the module itself) is not restricted, as for IPDR."""
    if not A.restricted(role):
        return
    row = request_for(session, kind, ref_id)
    if row is None:
        return
    if row.deleted_at is not None:
        raise HTTPException(403, "This report was deleted on the Report approvals page.")
    d = info(session, [row.id])[str(row.id)]
    if not A.can_download(role, d["status"], d["requested_role"]):
        why = (WAITING_MESSAGE if d["status"] == A.PENDING else
               "This report was rejected: see Report approvals." if d["status"] == A.REJECTED else
               "This report cannot be downloaded with your role.")
        raise HTTPException(403, why)


def history(session: Session, kind: str, case_ref: str) -> dict:
    """The requests of one kind of report of a case, by file name: who asked, when, and the approval as the history lists show it."""
    rows = session.execute(text("SELECT id, ref_id, file_name, format, requested_by, created_at, deleted_at FROM report_approvals "
                                "WHERE report_kind = :k AND case_ref = :c"), {"k": kind, "c": case_ref}).all()
    found = info(session, [r.id for r in rows])
    out = {}
    for r in rows:
        d = found[str(r.id)]
        out[r.file_name] = {"ref_id": r.ref_id, "format": r.format, "created_by": d["requested_by"] or r.requested_by,
                            "created_at": r.created_at.isoformat(),
                            "approval_status": "deleted" if r.deleted_at is not None else d["status"],
                            "decided_by": d["decided_by"], "decision_reason": d["decision_reason"]}
    return out


def released_name(session: Session, kind, ref_id: str) -> str | None:
    """The approved file name of a stored report (for its module's own download), or None when it has no request."""
    row = request_for(session, kind, ref_id)
    return row.file_name if row is not None else None


def sha256_of(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def same_hash(a: str, b: str) -> bool:
    return hmac.compare_digest(a or "", b or "")


# ---------------------------------------------------------------- notices (best effort, as for IPDR)


def notify_requested(case_ref: str, user: str, role: str, approval_id: str, label: str, resubmitted: bool = False) -> None:
    try:
        from app.casemgmt.models import CaseFamily
        from app.casemgmt.notifications import notify
        from app.db.models import User
        from app.db.session import SessionLocal
        from app.ipdr.exports.notices import REQUESTED, _approvers

        with SessionLocal() as session:
            requester = session.scalar(select(User).where(User.username == user))
            family = session.scalar(select(CaseFamily).where(CaseFamily.display_id == case_ref))
            people = _approvers(session, family, requester, role)
            notify(session, people, REQUESTED, family=family, actor=requester, export_id=approval_id, resubmitted=resubmitted,
                   report=label)
            session.commit()
    except Exception:  # noqa: BLE001
        log.warning("could not leave the 'report waiting' notice", exc_info=True)


def notify_decided(case_ref: str, requester_name: str, decider_name: str, approved: bool, approval_id: str, reason: str | None,
                   label: str) -> None:
    try:
        from app.casemgmt.models import CaseFamily
        from app.casemgmt.notifications import notify
        from app.db.models import User
        from app.db.session import SessionLocal
        from app.ipdr.exports.notices import DECIDED

        with SessionLocal() as session:
            requester = session.scalar(select(User).where(User.username == requester_name))
            decider = session.scalar(select(User).where(User.username == decider_name))
            family = session.scalar(select(CaseFamily).where(CaseFamily.display_id == case_ref))
            if requester is None:
                return
            notify(session, [requester.id], DECIDED, family=family, actor=decider, export_id=approval_id, approved=approved,
                   reason=reason, report=label)
            session.commit()
    except Exception:  # noqa: BLE001
        log.warning("could not leave the 'report decided' notice", exc_info=True)
