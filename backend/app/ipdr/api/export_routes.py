"""Export endpoints (SEC-13, IPDR-11).

* ``POST /api/v1/exports``: create a package from a source query (``export.create``: supervisor) for an
  **open case**, with a justification (≥ 20 characters) and optional recipient. Masked unless the
  exporter holds an active unmask grant for the case. Audited (``export.create``) in the same
  transaction as the ``exports`` row.
* ``GET /api/v1/exports``: list (``export.create`` or ``audit.read``), optionally by case.
* ``GET /api/v1/exports/{id}``: record and manifest. ``GET /api/v1/exports/{id}/verify``: re-hash files
  and check the signature with the system's public key and the recorded manifest hash.
* ``GET /api/v1/exports/{id}/files/{name}``: download one package file (``export.create``; audited).
* Approval (owner request 2026-12-17, ``exports/approval.py``): a report is requested, then approved or rejected by someone
  else before it can be downloaded. ``POST /{id}/approve``, ``/{id}/reject`` (reason), ``/{id}/resubmit`` (after a
  rejection, by the person who asked), ``GET /{id}/review/{name}`` (an approver opens the report before deciding;
  audited). ``GET /exports?status=pending|approved|rejected&mine=true`` filters the list. The list only shows what the
  caller may see; a download of a report that is not approved, or that the caller's role may not have, answers 403.
* ``POST /api/v1/exports/{id}/delete`` (E20, owner 2026-11-12): delete an export with a reason (``export.create``;
  audited ``export.delete``). The record stays as a tombstone, the package files are removed; deleted exports are left
  out of ``GET /exports`` unless ``include_deleted=true``; verify and download answer 410.
"""
from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.core.report_names import report_file_name
from app.ipdr.analytics.search import _iso, set_timeout
from app.ipdr.api.deps import client_ip, open_case, require, require_any
from app.ipdr.exports import approval as A
from app.ipdr.exports import notices
from app.ipdr.exports import service as X
from app.ipdr.exports import signing
from app.ipdr.exports.sources import ExportError
from app.ipdr.security import audit
from app.ipdr.security.accounts import Principal
from app.ipdr.security.masking import policy_for
from app.ipdr.security.permissions import AUDIT_READ, EXPORT_CREATE

router = APIRouter(prefix="/api/v1/exports", tags=["exports"])


class ExportRequest(BaseModel):
    case_ref: str = Field(min_length=3, max_length=128)
    source: Literal["flows", "aaa_sessions", "cdrs", "nat_resolution", "subscriber_timeline", "ti_matches", "anomalies",
                    "case_report"]                     # E18: formal case report (PDF / XLSX, chosen sections)
    params: dict
    format: Literal["csv", "xlsx", "pdf"]
    justification: str = Field(min_length=20, max_length=2000)
    recipient: str | None = Field(default=None, max_length=200)


_reader = require_any(EXPORT_CREATE, AUDIT_READ)


class DeleteBody(BaseModel):
    reason: str = Field(min_length=5, max_length=500)


@router.post("", status_code=201)
def create(body: ExportRequest, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    s = request.app.state.settings
    if not A.may_request(p.kh_role):
        raise HTTPException(403, "your role can download approved reports but cannot request them")
    with request.app.state.engine.begin() as conn:
        open_case(conn, body.case_ref, p)
        case_id = conn.execute(text("SELECT id FROM case_links WHERE case_ref = :c"), {"c": body.case_ref}).scalar_one()
        policy = policy_for(conn, p, body.case_ref, approval_required=s.UNMASK_REQUIRES_APPROVAL,
                            masking=s.MASKING_ENABLED)
        set_timeout(conn, s.EXPORT_TIMEOUT_S)
        try:
            r = X.create_export(conn, s, actor_username=p.actor.username, user_id=p.user_id, case_ref=body.case_ref,
                                case_id=case_id, source_type=body.source, params=body.params, fmt=body.format,
                                justification=body.justification, recipient=body.recipient, policy=policy)
        except ExportError as exc:
            raise HTTPException(422, str(exc)) from None
        except OperationalError as exc:
            if getattr(exc.orig, "sqlstate", None) == "57014":
                raise HTTPException(503, f"export exceeded {s.EXPORT_TIMEOUT_S} s; narrow the query") from None
            raise
        set_timeout(conn, 0)
        try:
            if A.restricted(p.kh_role):                    # the request, and for a super admin the approval on the spot
                _add_event(conn, r.export_id, "requested", p, None)
                if p.kh_role == A.SUPER_ADMIN:
                    _add_event(conn, r.export_id, "approved", p, "approved on the spot (super admin)")
            if r.key_created:
                audit.append(conn, p.actor, "export.keygen", target_type="signing_key",
                             target_ref=r.manifest["key_fingerprint"], client_ip=client_ip(request),
                             details={"algorithm": "Ed25519", "fingerprint": r.manifest["key_fingerprint"]})
            audit.append(conn, p.actor, "export.create", target_type="export", target_ref=r.export_id,
                         case_ref=body.case_ref, justification=body.justification, client_ip=client_ip(request),
                         details={"source": body.source, "format": body.format, "rows": r.row_count,
                                  "query_sha256": r.manifest["query_sha256"], "manifest_sha256": r.manifest_sha256,
                                  "key_fingerprint": r.manifest["key_fingerprint"], "masked": r.manifest["masked"],
                                  "grant_id": r.manifest["grant_id"], "recipient": body.recipient,
                                  "files": [f["name"] for f in r.manifest["files"]],
                                  "source_batches": len(r.manifest["source_batches"]),
                                  **({"sections": [x["id"] for x in r.manifest["report"]["sections"]]}
                                     if "report" in r.manifest else {})})
        except Exception:
            X.remove_package(r.directory)
            raise
    waiting = A.restricted(p.kh_role) and p.kh_role != A.SUPER_ADMIN
    if waiting:
        notices.report_requested(body.case_ref, p.kh_user, p.kh_role, r.export_id)
    return {"export_id": r.export_id, "rows": r.row_count, "masked": r.manifest["masked"],
            "approval_status": A.PENDING if waiting else A.APPROVED,
            "manifest_sha256": r.manifest_sha256, "key_fingerprint": r.manifest["key_fingerprint"],
            "files": [f["name"] for f in r.manifest["files"]] + ["manifest.json", "manifest.sig", "signing_key.pub.pem"]}


def _add_event(conn, export_id, event: str, p: Principal, reason: str | None) -> None:
    conn.execute(text("INSERT INTO export_approvals (export_id, event, kh_user, kh_role, reason) "
                      "VALUES (:e, :ev, :u, :r, :why)"),
                 {"e": export_id, "ev": event, "u": p.kh_user, "r": p.kh_role, "why": reason})


def _approval_info(conn, ids) -> dict:
    """Per export: its status and the people behind it, from the events (no events: made before approvals, so approved)."""
    ids = [i for i in ids]
    info = {str(i): {"status": A.APPROVED, "requested_by": None, "requested_role": None, "decided_by": None,
                     "decided_role": None, "decided_at": None, "decision_reason": None, "note": None} for i in ids}
    if not ids:
        return info
    rows = conn.execute(text("SELECT export_id, event, kh_user, kh_role, reason, created_at FROM export_approvals "
                             "WHERE export_id = ANY(:ids) ORDER BY id"), {"ids": ids}).all()
    for e in rows:
        d = info[str(e.export_id)]
        d["status"] = A.status_of(e.event)
        if e.event == "requested":
            d["requested_by"], d["requested_role"] = e.kh_user, e.kh_role
        elif e.event == "resubmitted":
            d["note"] = e.reason
        elif e.event in ("approved", "rejected"):
            d["decided_by"], d["decided_role"], d["decided_at"], d["decision_reason"] = e.kh_user, e.kh_role, _iso(e.created_at), e.reason
    return info


def _may_see(p: Principal, r, d: dict) -> bool:
    return A.can_see(p.kh_role, p.kh_user, d["status"], d["requested_role"], d["requested_by"], p.may_open(r.case_ref))


def _seen(conn, p: Principal, export_id: str):
    """The record and its approval info, or 404 when the caller may not see this report."""
    r = _record(conn, export_id, p)
    d = _approval_info(conn, [r.id])[str(r.id)]
    if not _may_see(p, r, d):
        raise HTTPException(404, f"no export {export_id}")
    return r, d


def _record(conn, export_id: str, p=None):
    try:
        eid = uuid.UUID(export_id)
    except ValueError:
        raise HTTPException(404, f"no export {export_id}") from None
    row = conn.execute(text("SELECT e.*, c.case_ref, u.username FROM exports e JOIN case_links c ON c.id = e.case_id "
                            "JOIN app_user u ON u.id = e.created_by WHERE e.id = :i"), {"i": eid}).first()
    if row is None or (p is not None and not p.may_open(row.case_ref)):
        raise HTTPException(404, f"no export {export_id}")
    return row


def _out(r, d: dict | None = None) -> dict:
    d = d or {"status": A.APPROVED, "requested_by": None, "requested_role": None, "decided_by": None, "decided_role": None,
              "decided_at": None, "decision_reason": None, "note": None}
    return {"approval_status": d["status"], "requested_role": d["requested_role"], "decided_by": d["decided_by"],
            "decided_role": d["decided_role"], "decided_at": d["decided_at"], "decision_reason": d["decision_reason"],
            "resubmit_note": d["note"],
            "export_id": str(r.id), "case_ref": r.case_ref, "created_by": d["requested_by"] or r.username, "created_at": _iso(r.created_at),
            "source": r.source_type, "format": r.format, "rows": r.row_count, "masked": r.masked,
            "grant_id": str(r.grant_id) if r.grant_id else None, "justification": r.justification,
            "recipient": r.recipient, "query_sha256": r.query_sha256, "manifest_sha256": r.manifest_sha256,
            "key_fingerprint": r.key_fingerprint, "files": r.files,
            "deleted_at": _iso(r.deleted_at), "deleted_by": r.deleted_by, "delete_reason": r.delete_reason}


def _alive(r, export_id: str):
    if r.deleted_at is not None:
        raise HTTPException(410, f"export {export_id} was deleted by {r.deleted_by} at {_iso(r.deleted_at)}")
    return r


@router.get("")
def list_exports(request: Request, case_ref: str | None = None, include_deleted: bool = False,
                 status: Literal["pending", "approved", "rejected"] | None = None, mine: bool = False,
                 p: Principal = Depends(_reader)):
    with request.app.state.engine.connect() as conn:
        rows = conn.execute(text("SELECT e.*, c.case_ref, u.username FROM exports e JOIN case_links c ON c.id = e.case_id "
                                 "JOIN app_user u ON u.id = e.created_by WHERE (CAST(:c AS text) IS NULL OR c.case_ref = :c) "
                                 "AND (:d OR e.deleted_at IS NULL) "
                                 "ORDER BY e.created_at DESC"), {"c": case_ref, "d": include_deleted}).all()
        info = _approval_info(conn, [r.id for r in rows])
    out = []
    for r in rows:
        d = info[str(r.id)]
        if not p.may_open(r.case_ref) or not _may_see(p, r, d):
            continue
        if status and d["status"] != status:
            continue
        if mine and d["requested_by"] != p.kh_user:
            continue
        out.append({**_out(r, d), "can_decide": d["status"] == A.PENDING and A.can_decide(
                        p.kh_role, p.kh_user, d["requested_role"], d["requested_by"], True),
                    "can_download": A.can_download(p.kh_role, d["status"], d["requested_role"]),
                    "can_resubmit": A.can_resubmit(p.kh_user, d["status"], d["requested_by"])})
    return out


@router.get("/{export_id}")
def get_export(export_id: str, request: Request, p: Principal = Depends(_reader)):
    s = request.app.state.settings
    with request.app.state.engine.connect() as conn:
        r, d = _seen(conn, p, export_id)
    if r.deleted_at is not None:                      # E20: tombstone, the package files are gone
        return {**_out(r, d), "manifest": None}
    manifest = json.loads((Path(s.EXPORT_DIR) / r.storage_path / "manifest.json").read_bytes())
    return {**_out(r, d), "manifest": manifest}


def _integrity(request: Request, r) -> dict:
    """Re-hash the package files and check the signature and the database record (the manual ``/verify`` and every download)."""
    s = request.app.state.settings
    pub = signing.public_path(s.EXPORT_SIGNING_KEY)
    result = X.verify_package(Path(s.EXPORT_DIR) / r.storage_path, pub.read_bytes() if pub.exists() else None)
    db_ok = result.get("manifest_sha256") == r.manifest_sha256 and result.get("key_fingerprint") == r.key_fingerprint
    if not db_ok:
        result["problems"].append("manifest does not match the export record in the database")
    return {**result, "database_record_matches": db_ok, "valid": result["valid"] and db_ok}


@router.get("/{export_id}/verify")
def verify_export(export_id: str, request: Request, p: Principal = Depends(_reader)):
    with request.app.state.engine.connect() as conn:
        r, _d = _seen(conn, p, export_id)
        r = _alive(r, export_id)
    return _integrity(request, r)


def _download_name(conn, r, name: str) -> str:
    """A PDF of the package is saved as ``<case>-IPDR-REPORT-<n>-v1.pdf`` (n: this export's place among the case's exports); the
    other files keep their names, because the signed manifest lists the package files by name."""
    if not name.lower().endswith(".pdf"):
        return name
    number = conn.execute(text("SELECT count(*) FROM exports x WHERE x.case_id = :c AND (x.created_at, x.id) <= (:at, :id)"),
                          {"c": r.case_id, "at": r.created_at, "id": r.id}).scalar()
    return report_file_name(r.case_ref, "IPDR-REPORT", int(number or 1))       # KH-2026-0007-IPDR-REPORT-0001-v1.pdf


@router.get("/{export_id}/files/{name}")
def download(export_id: str, name: str, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    s = request.app.state.settings
    with request.app.state.engine.begin() as conn:
        r, d = _seen(conn, p, export_id)
        r = _alive(r, export_id)
        if not A.can_download(p.kh_role, d["status"], d["requested_role"]):
            why = ("is waiting for approval" if d["status"] == A.PENDING else "was rejected" if d["status"] == A.REJECTED
                   else "cannot be downloaded with your role")
            raise HTTPException(403, f"this report {why}")
        if name not in {f["name"] for f in r.files}:
            raise HTTPException(404, f"no file {name!r} in export {export_id}")
        check = _integrity(request, r)      # every download is verified by the server: signature, file hashes, database record
        if not check["valid"]:
            missing = not (Path(s.EXPORT_DIR) / r.storage_path).exists()
            raise HTTPException(409, "the report's files are not on this server (it was made on another server): open it there"
                                if missing else "the report failed its integrity check and is not released: " + "; ".join(check["problems"]))
        audit.append(conn, p.actor, "export.download", target_type="export", target_ref=str(r.id), case_ref=r.case_ref,
                     client_ip=client_ip(request), details={"file": name})
        saved_as = _download_name(conn, r, name)
    return FileResponse(Path(s.EXPORT_DIR) / r.storage_path / name, filename=saved_as)


class DecisionBody(BaseModel):
    reason: str | None = Field(default=None, max_length=500)


class ResubmitBody(BaseModel):
    note: str = Field(min_length=5, max_length=500)


@router.get("/{export_id}/review/{name}")
def review(export_id: str, name: str, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    """An approver opens the report before deciding (audited as ``export.review``). Not a download for use."""
    s = request.app.state.settings
    with request.app.state.engine.begin() as conn:
        r, d = _seen(conn, p, export_id)
        r = _alive(r, export_id)
        if not A.can_decide(p.kh_role, p.kh_user, d["requested_role"], d["requested_by"], p.may_open(r.case_ref)):
            raise HTTPException(403, "only a person who may approve this report can open it for review")
        if name not in {f["name"] for f in r.files}:
            raise HTTPException(404, f"no file {name!r} in export {export_id}")
        audit.append(conn, p.actor, "export.review", target_type="export", target_ref=str(r.id), case_ref=r.case_ref,
                     client_ip=client_ip(request), details={"file": name, "reviewer": p.kh_user, "role": p.kh_role})
        saved_as = _download_name(conn, r, name)
    return FileResponse(Path(s.EXPORT_DIR) / r.storage_path / name, filename=saved_as)


def _decide(export_id: str, approve: bool, body: DecisionBody, request: Request, p: Principal) -> dict:
    reason = (body.reason or "").strip() or None
    if not approve and (reason is None or len(reason) < 5):
        raise HTTPException(422, "say why the report is rejected (at least 5 characters)")
    with request.app.state.engine.begin() as conn:
        r, d = _seen(conn, p, export_id)
        r = _alive(r, export_id)
        if d["status"] != A.PENDING:
            raise HTTPException(409, f"this report is already {d['status']}")
        if not A.can_decide(p.kh_role, p.kh_user, d["requested_role"], d["requested_by"], p.may_open(r.case_ref)):
            raise HTTPException(403, "you may not approve or reject this report (your own report, another station, or a role "
                                     "that does not approve it)")
        _add_event(conn, r.id, "approved" if approve else "rejected", p, reason)
        audit.append(conn, p.actor, "export.approve" if approve else "export.reject", target_type="export",
                     target_ref=str(r.id), case_ref=r.case_ref, client_ip=client_ip(request),
                     details={"decided_by": p.kh_user, "role": p.kh_role, "requested_by": d["requested_by"],
                              "reason": reason})
    notices.report_decided(r.case_ref, d["requested_by"], p.kh_user, approve, str(r.id), reason)
    return {"export_id": str(r.id), "approval_status": A.APPROVED if approve else A.REJECTED}


@router.post("/{export_id}/approve")
def approve_export(export_id: str, request: Request, body: DecisionBody | None = None,
                   p: Principal = Depends(require(EXPORT_CREATE))):
    return _decide(export_id, True, body or DecisionBody(), request, p)


@router.post("/{export_id}/reject")
def reject_export(export_id: str, body: DecisionBody, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    return _decide(export_id, False, body, request, p)


@router.post("/{export_id}/resubmit")
def resubmit_export(export_id: str, body: ResubmitBody, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    """After a rejection the person who asked can send the same report again, with a note on what was fixed. A report with
    different content is a new request."""
    with request.app.state.engine.begin() as conn:
        r, d = _seen(conn, p, export_id)
        r = _alive(r, export_id)
        if not A.can_resubmit(p.kh_user, d["status"], d["requested_by"]):
            raise HTTPException(403, "only the person who asked for a rejected report can send it again")
        _add_event(conn, r.id, "resubmitted", p, body.note.strip())
        audit.append(conn, p.actor, "export.resubmit", target_type="export", target_ref=str(r.id), case_ref=r.case_ref,
                     client_ip=client_ip(request), details={"requested_by": p.kh_user, "note": body.note.strip()})
    notices.report_requested(r.case_ref, p.kh_user, p.kh_role, str(r.id), resubmitted=True)
    return {"export_id": str(r.id), "approval_status": A.PENDING}


@router.post("/{export_id}/delete")
def delete_export(export_id: str, body: DeleteBody, request: Request, p: Principal = Depends(require(EXPORT_CREATE))):
    """E20 (owner 2026-11-12): delete an export with a reason; tombstone kept, package files removed, audited."""
    s = request.app.state.settings
    with request.app.state.engine.begin() as conn:
        r, d = _seen(conn, p, export_id)
        if A.restricted(p.kh_role) and p.kh_role != A.SUPER_ADMIN and d["requested_by"] != p.kh_user:
            raise HTTPException(403, "only the person who asked for a report, or a super admin, can delete it")
        try:
            out = X.delete_export(conn, s, r.id, reason=body.reason, actor=p.actor, client_ip=client_ip(request))
        except ExportError as exc:
            raise HTTPException(409 if "already deleted" in str(exc) else 422, str(exc)) from None
    X.remove_package(Path(s.EXPORT_DIR) / out.pop("storage_path"))       # after the commit, as for uploads
    return out
