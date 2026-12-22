"""Report approvals of CDR and Case Management reports: the endpoints the Report approvals page calls (owner request 2026-12-22).

The same actions and rules as IPDR (app/ipdr/api/export_routes.py, app/ipdr/exports/approval.py):

* ``GET  /api/v1/report-approvals?status=pending|approved|rejected&mine=true``: what the caller may see.
* ``GET  /api/v1/report-approvals/{id}/file``: download an approved report (403 while waiting or rejected; checked against its
  recorded SHA-256 first).
* ``GET  /api/v1/report-approvals/{id}/review``: an approver opens the report before deciding.
* ``POST /api/v1/report-approvals/{id}/approve | reject (reason) | resubmit (note) | delete (reason)``.

Every action is audited (``report_approval.*``). Nothing here changes IPDR reports, which keep their own endpoints.
"""
from __future__ import annotations

import io
import re
import uuid
from urllib.parse import quote

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, text

from app.auth.dependencies import CurrentUser
from app.casemgmt.access import case_condition
from app.casemgmt.api import Audit, Audited, DbSession
from app.casemgmt.errors import NotVisible
from app.casemgmt.models import CaseFamily
from app.casemgmt.storage import EvidenceStore, get_evidence_store
from app.ipdr.exports import approval as A
from app.report_approvals import service as R

router = APIRouter(prefix="/v1/report-approvals", tags=["report approvals"])
Store = Annotated[EvidenceStore, Depends(get_evidence_store)]


class DecisionBody(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class NoteBody(BaseModel):
    note: str = Field(min_length=5, max_length=500)


class ReasonBody(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


def _role(user) -> str:
    return str(getattr(user.org_role, "value", user.org_role) or "viewer")


def _in_scope(db, user, case_ref: str) -> bool:
    return db.scalar(select(CaseFamily.id).where(CaseFamily.display_id == case_ref, case_condition(user))) is not None


def _out(r, d: dict) -> dict:
    return {"id": str(r.id), "module": r.module, "report_kind": r.report_kind, "label": R.LABEL[r.report_kind],
            "subtitle": R.SUBTITLE[r.report_kind], "case_ref": r.case_ref, "file_name": r.file_name, "format": r.format,
            "rows": r.row_count, "size_bytes": r.size_bytes, "sha256": r.sha256, "justification": r.justification,
            "created_by": d["requested_by"] or r.requested_by, "requested_role": d["requested_role"] or r.requested_role,
            "created_at": r.created_at.isoformat(), "approval_status": d["status"], "decided_by": d["decided_by"],
            "decided_role": d["decided_role"], "decided_at": d["decided_at"], "decision_reason": d["decision_reason"],
            "resubmit_note": d["note"]}


_COLUMNS = ("id, module, report_kind, case_ref, ref_id, file_name, format, media_type, sha256, size_bytes, row_count, justification, "
            "requested_by, requested_role, created_at, deleted_at")


def _may_see(user, r, d: dict, scope: bool) -> bool:
    return A.can_see(_role(user), user.username, d["status"], d["requested_role"], d["requested_by"], scope)


def _seen(db, user, approval_id: str):
    try:
        aid = uuid.UUID(approval_id)
    except ValueError:
        raise HTTPException(404, "no such report") from None
    r = db.execute(text(f"SELECT {_COLUMNS} FROM report_approvals WHERE id = :i"), {"i": aid}).first()
    if r is None or r.deleted_at is not None:
        raise HTTPException(404, "no such report")
    scope = _in_scope(db, user, r.case_ref)
    d = R.info(db, [r.id])[str(r.id)]
    if not scope or not _may_see(user, r, d, scope):
        raise HTTPException(404, "no such report")
    return r, d


@router.get("")
def list_requests(user: CurrentUser, db: DbSession, audit: Audit,
                  status: Literal["pending", "approved", "rejected"] | None = None, mine: bool = False) -> list[dict]:
    with Audited(db, audit, user, "report_approval.list", "report_approval") as event:
        rows = db.execute(text(f"SELECT {_COLUMNS} FROM report_approvals WHERE deleted_at IS NULL ORDER BY created_at DESC")).all()
        info = R.info(db, [r.id for r in rows])
        cases = {r.case_ref for r in rows}
        visible = set(db.scalars(select(CaseFamily.display_id).where(CaseFamily.display_id.in_(cases), case_condition(user)))) if cases else set()
        role, out = _role(user), []
        for r in rows:
            d = info[str(r.id)]
            if r.case_ref not in visible or not _may_see(user, r, d, True):
                continue
            if status and d["status"] != status:
                continue
            if mine and d["requested_by"] != user.username:
                continue
            out.append({**_out(r, d),
                        "can_decide": d["status"] == A.PENDING and A.can_decide(role, user.username, d["requested_role"], d["requested_by"], True),
                        "can_download": A.can_download(role, d["status"], d["requested_role"]),
                        "can_resubmit": A.can_resubmit(user.username, d["status"], d["requested_by"])})
        event.read(listed=len(out), status=status, mine=mine)
    return out


def _attachment(name: str) -> str:
    plain = re.sub(r"[^A-Za-z0-9._-]", "_", name) or "report"
    return f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name)}"


def _send(db, user, r, store) -> StreamingResponse:
    """The report's file, checked against the SHA-256 recorded when it was requested. Case reports are read from the evidence
    store (and the download is recorded there too); CDR reports from the copy kept with the request."""
    headers = {"Content-Disposition": _attachment(r.file_name), "Cache-Control": "no-store", "X-Report-SHA256": r.sha256}
    if r.module == "case":
        from app.casemgmt.governance import reports as case_reports
        from app.casemgmt.models import ReportDownload

        try:
            export = case_reports.visible_export(db, user, r.ref_id)
        except NotVisible:
            raise HTTPException(404, "no such report") from None
        check = case_reports.check_stored(db, store, user, export)
        if check.result != "match":
            db.commit()
            raise HTTPException(409, "the report failed its integrity check and is not released")
        db.add(ReportDownload(report_export_id=export.id, token_id=uuid.uuid4().hex, downloaded_by=user.id,
                              verified_sha256=check.computed_sha256))
        db.flush()
        headers["Content-Length"] = str(export.size_bytes)
        return StreamingResponse(store.chunks(export.storage_key), media_type="application/pdf", headers=headers)
    content = db.execute(text("SELECT content FROM report_approvals WHERE id = :i"), {"i": r.id}).scalar()
    if content is None or not R.same_hash(R.sha256_of(bytes(content)), r.sha256):
        raise HTTPException(409, "the report failed its integrity check and is not released")
    headers["Content-Length"] = str(len(content))
    return StreamingResponse(io.BytesIO(bytes(content)), media_type=r.media_type, headers=headers)


@router.get("/{approval_id}/file")
def download(approval_id: str, user: CurrentUser, db: DbSession, audit: Audit, store: Store) -> StreamingResponse:
    with Audited(db, audit, user, "report_approval.download", "report_approval", approval_id) as event:
        r, d = _seen(db, user, approval_id)
        if not A.can_download(_role(user), d["status"], d["requested_role"]):
            why = ("is waiting for approval" if d["status"] == A.PENDING else "was rejected" if d["status"] == A.REJECTED
                   else "cannot be downloaded with your role")
            raise HTTPException(403, f"this report {why}")
        response = _send(db, user, r, store)
        event.write(case=r.case_ref, report=r.file_name, sha256=r.sha256)
    return response


@router.get("/{approval_id}/review")
def review(approval_id: str, user: CurrentUser, db: DbSession, audit: Audit, store: Store) -> StreamingResponse:
    """An approver opens the report before deciding (audited). Not a download for use."""
    with Audited(db, audit, user, "report_approval.review", "report_approval", approval_id) as event:
        r, d = _seen(db, user, approval_id)
        if not A.can_decide(_role(user), user.username, d["requested_role"], d["requested_by"], True):
            raise HTTPException(403, "only a person who may approve this report can open it for review")
        response = _send(db, user, r, store)
        event.write(case=r.case_ref, report=r.file_name)
    return response


def _decide(approval_id: str, approve: bool, body: DecisionBody, user, db, audit) -> dict:
    reason = (body.reason or "").strip() or None
    if not approve and (reason is None or len(reason) < 5):
        raise HTTPException(422, "say why the report is rejected (at least 5 characters)")
    role = _role(user)
    with Audited(db, audit, user, "report_approval.approve" if approve else "report_approval.reject", "report_approval",
                 approval_id) as event:
        r, d = _seen(db, user, approval_id)
        if d["status"] != A.PENDING:
            raise HTTPException(409, f"this report is already {d['status']}")
        if not A.can_decide(role, user.username, d["requested_role"], d["requested_by"], True):
            raise HTTPException(403, "you may not approve or reject this report (your own report, another station, or a role "
                                     "that does not approve it)")
        R.add_event(db, r.id, "approved" if approve else "rejected", user.username, role, reason)
        event.write(case=r.case_ref, report=r.file_name, requested_by=d["requested_by"], reason=reason)
    R.notify_decided(r.case_ref, d["requested_by"], user.username, approve, str(r.id), reason, R.LABEL[r.report_kind])
    return {"id": str(r.id), "approval_status": A.APPROVED if approve else A.REJECTED}


@router.post("/{approval_id}/approve")
def approve(approval_id: str, user: CurrentUser, db: DbSession, audit: Audit, body: DecisionBody | None = None) -> dict:
    return _decide(approval_id, True, body or DecisionBody(), user, db, audit)


@router.post("/{approval_id}/reject")
def reject(approval_id: str, body: DecisionBody, user: CurrentUser, db: DbSession, audit: Audit) -> dict:
    return _decide(approval_id, False, body, user, db, audit)


@router.post("/{approval_id}/resubmit")
def resubmit(approval_id: str, body: NoteBody, user: CurrentUser, db: DbSession, audit: Audit) -> dict:
    """After a rejection the person who asked sends the same report again, with a note on what was fixed."""
    role = _role(user)
    with Audited(db, audit, user, "report_approval.resubmit", "report_approval", approval_id) as event:
        r, d = _seen(db, user, approval_id)
        if not A.can_resubmit(user.username, d["status"], d["requested_by"]):
            raise HTTPException(403, "only the person who asked for a rejected report can send it again")
        R.add_event(db, r.id, "resubmitted", user.username, role, body.note.strip())
        event.write(case=r.case_ref, report=r.file_name, note=body.note.strip())
    R.notify_requested(r.case_ref, user.username, role, str(r.id), R.LABEL[r.report_kind], resubmitted=True)
    return {"id": str(r.id), "approval_status": A.PENDING}


@router.post("/{approval_id}/delete")
def delete(approval_id: str, body: ReasonBody, user: CurrentUser, db: DbSession, audit: Audit) -> dict:
    """Delete a request with a reason (the requester or a super admin). The record stays as a tombstone; a CDR report's kept
    copy is removed. A case report stays in its case (case records are permanent) but can no longer be downloaded."""
    role = _role(user)
    with Audited(db, audit, user, "report_approval.delete", "report_approval", approval_id) as event:
        r, d = _seen(db, user, approval_id)
        if role != A.SUPER_ADMIN and d["requested_by"] != user.username:
            raise HTTPException(403, "only the person who asked for a report, or a super admin, can delete it")
        db.execute(text("UPDATE report_approvals SET deleted_at = now(), deleted_by = :u, delete_reason = :why, content = NULL "
                        "WHERE id = :i"), {"u": user.username, "why": body.reason.strip(), "i": r.id})
        event.write(case=r.case_ref, report=r.file_name, reason=body.reason.strip())
    return {"id": str(r.id), "deleted": True}
