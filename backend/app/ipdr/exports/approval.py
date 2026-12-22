"""Who may request, approve, see and download an IPDR report (owner request 2026-12-17).

A report is *requested* by a person (their Knight Hawk username and role travel in the IPDR token), then *approved* or
*rejected* by someone else before it can be downloaded:

    requested by                       approved by                                     downloaded by (after approval)
    investigator, sub-investigator     supervisor or administrator of the case's       everyone who may open the case:
                                       station, or any super admin                     investigator, sub-investigator, analyst, viewer,
                                                                                       supervisor, administrator, super admin
    supervisor                         a super admin                                   the supervisor and super admins
    administrator                      a super admin                                   the administrator and super admins
    super admin                        nobody (approved on the spot)                   super admins

Nobody approves their own report except a super admin. Analysts and viewers can only download. A token without a
Knight Hawk role (IPDR's own login, used for administration) is not restricted by any of this.

This module only decides; the database work is in ``api/export_routes.py``. The status of a report is the latest of its
events (``export_approvals``); a report with no events was made before this rule and counts as approved.
"""
from __future__ import annotations

PENDING, APPROVED, REJECTED = "pending", "approved", "rejected"

SUPER_ADMIN = "super_admin"
ADMINISTRATOR = "administrator"
SUPERVISOR = "supervisor"
INVESTIGATOR_CLASS = frozenset({"investigator", "sub_investigator"})
MANAGER_CLASS = frozenset({SUPERVISOR, ADMINISTRATOR})                    # approve investigators of their own stations
REQUESTERS = INVESTIGATOR_CLASS | MANAGER_CLASS | {SUPER_ADMIN}            # may create a report request


def restricted(role: str | None) -> bool:
    """False for a token that carries no Knight Hawk role (IPDR's own login): no approval rules apply to it."""
    return role is not None


def may_request(role: str | None) -> bool:
    return not restricted(role) or role in REQUESTERS


def status_of(latest_event: str | None) -> str:
    """The status for the latest event of a report (None: made before approvals existed)."""
    return {None: APPROVED, "requested": PENDING, "resubmitted": PENDING, "approved": APPROVED, "rejected": REJECTED}[latest_event]


def can_decide(decider_role: str | None, decider_user: str | None, creator_role: str | None, creator_user: str | None,
               case_in_scope: bool) -> bool:
    """May this person approve or reject a report made by ``creator_user``?  ``case_in_scope``: the case is one they may
    open (for a supervisor or administrator that means a case of their own station)."""
    if not restricted(decider_role):
        return False
    if decider_role == SUPER_ADMIN:
        return True                                         # every station, and their own reports
    if decider_role in MANAGER_CLASS:
        return creator_role in INVESTIGATOR_CLASS and decider_user != creator_user and case_in_scope
    return False


def may_download_role(viewer_role: str | None, creator_role: str | None) -> bool:
    """Who may download an *approved* report, judged by the role of the person who requested it."""
    if not restricted(viewer_role) or not restricted(creator_role):
        return True                                         # made or opened outside the approval rules
    if creator_role in INVESTIGATOR_CLASS:
        return True                                         # anyone who can open the case
    if viewer_role == SUPER_ADMIN:
        return True
    return viewer_role == creator_role and creator_role in MANAGER_CLASS


def can_download(viewer_role: str | None, status: str, creator_role: str | None) -> bool:
    return status == APPROVED and may_download_role(viewer_role, creator_role)


def can_see(viewer_role: str | None, viewer_user: str | None, status: str, creator_role: str | None,
            creator_user: str | None, case_in_scope: bool) -> bool:
    """Whether the report appears in this person's list at all."""
    if not restricted(viewer_role) or not restricted(creator_role):
        return True
    if viewer_user == creator_user or viewer_role == SUPER_ADMIN:
        return True
    if status == APPROVED:
        return may_download_role(viewer_role, creator_role)
    # Waiting or rejected: only the people who may decide on it (and its owner, above) see it.
    return can_decide(viewer_role, viewer_user, creator_role, creator_user, case_in_scope)


def can_resubmit(viewer_user: str | None, status: str, creator_user: str | None) -> bool:
    return status == REJECTED and viewer_user is not None and viewer_user == creator_user
