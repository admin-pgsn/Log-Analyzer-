"""Knight Hawk notices for IPDR report approvals (owner request 2026-12-17).

IPDR runs inside the same application as Knight Hawk, so a report request can leave a notice in the people's
notification list: approvers are told a request is waiting, the requester is told the decision. Failing to leave a
notice never blocks the report itself (everything here is best effort and logged).
"""
from __future__ import annotations

import logging

from sqlalchemy import select

log = logging.getLogger(__name__)

REQUESTED = "ipdr.report_requested"
DECIDED = "ipdr.report_decided"


def _approvers(session, family, requester, requester_role: str):
    from app.casemgmt.enums import OrgRole
    from app.casemgmt.models import UserStation
    from app.db.models import User

    super_admins = User.org_role == OrgRole.SUPER_ADMIN.value
    if requester_role in ("investigator", "sub_investigator") and family is not None:
        here = select(UserStation.user_id).where(UserStation.station_id == family.station_id, UserStation.revoked_at.is_(None))
        who = super_admins | (User.org_role.in_([OrgRole.SUPERVISOR.value, OrgRole.ADMINISTRATOR.value]) & User.id.in_(here))
    else:
        who = super_admins                                   # a supervisor's or administrator's report: super admins only
    return session.scalars(select(User.id).where(User.is_active.is_(True), who)).all()


def report_requested(case_ref: str, requester_username: str, requester_role: str, export_id: str, resubmitted: bool = False) -> None:
    """A report is waiting: tell the people who may decide on it."""
    try:
        from app.casemgmt.models import CaseFamily
        from app.casemgmt.notifications import notify
        from app.db.models import User
        from app.db.session import SessionLocal

        with SessionLocal() as session:
            requester = session.scalar(select(User).where(User.username == requester_username))
            family = session.scalar(select(CaseFamily).where(CaseFamily.display_id == case_ref))
            people = _approvers(session, family, requester, requester_role)
            notify(session, people, REQUESTED, family=family, actor=requester, export_id=export_id, resubmitted=resubmitted)
            session.commit()
    except Exception:  # noqa: BLE001
        log.warning("could not leave the 'report waiting' notice", exc_info=True)


def report_decided(case_ref: str, requester_username: str, decider_username: str, approved: bool, export_id: str,
                   reason: str | None) -> None:
    """A decision was made: tell the person who asked for the report."""
    try:
        from app.casemgmt.models import CaseFamily
        from app.casemgmt.notifications import notify
        from app.db.models import User
        from app.db.session import SessionLocal

        with SessionLocal() as session:
            requester = session.scalar(select(User).where(User.username == requester_username))
            decider = session.scalar(select(User).where(User.username == decider_username))
            family = session.scalar(select(CaseFamily).where(CaseFamily.display_id == case_ref))
            if requester is None:
                return
            notify(session, [requester.id], DECIDED, family=family, actor=decider, export_id=export_id, approved=approved,
                   reason=reason)
            session.commit()
    except Exception:  # noqa: BLE001
        log.warning("could not leave the 'report decided' notice", exc_info=True)
