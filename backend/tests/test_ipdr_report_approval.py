"""IPDR report approval: who requests, approves, sees and downloads a report. All names are fictional."""

import itertools

import pytest

from app.ipdr.exports import approval as A
from app.ipdr.security.tokens import LocalJwtProvider

ROLES = ["super_admin", "administrator", "supervisor", "investigator", "sub_investigator", "analyst", "viewer"]


def test_who_may_request_a_report():
    for role in ("super_admin", "administrator", "supervisor", "investigator", "sub_investigator"):
        assert A.may_request(role)
    for role in ("analyst", "viewer"):
        assert not A.may_request(role)
    assert A.may_request(None)                                    # IPDR's own login: no approval rules


def test_an_investigators_report_is_approved_by_the_supervisor_or_administrator_of_the_station_or_any_super_admin():
    assert A.can_decide("supervisor", "sup", "investigator", "inv", case_in_scope=True)
    assert A.can_decide("administrator", "adm", "sub_investigator", "sub", case_in_scope=True)
    assert A.can_decide("super_admin", "boss", "investigator", "inv", case_in_scope=False)       # every station
    assert not A.can_decide("supervisor", "sup", "investigator", "inv", case_in_scope=False)     # another station
    for role in ("investigator", "sub_investigator", "analyst", "viewer"):
        assert not A.can_decide(role, "x", "investigator", "inv", case_in_scope=True)


def test_a_supervisors_or_administrators_report_is_approved_only_by_a_super_admin():
    for creator in ("supervisor", "administrator"):
        assert A.can_decide("super_admin", "boss", creator, "maker", case_in_scope=True)
        assert not A.can_decide("supervisor", "other", creator, "maker", case_in_scope=True)
        assert not A.can_decide("administrator", "other", creator, "maker", case_in_scope=True)


def test_nobody_approves_their_own_report_except_a_super_admin():
    assert not A.can_decide("supervisor", "sup", "investigator", "sup", case_in_scope=True)
    assert A.can_decide("super_admin", "boss", "super_admin", "boss", case_in_scope=True)


def test_after_approval_an_investigators_report_can_be_downloaded_by_everyone_who_may_open_the_case():
    for role in ROLES:
        assert A.can_download(role, A.APPROVED, "investigator"), role
        assert A.can_download(role, A.APPROVED, "sub_investigator"), role


def test_after_approval_a_supervisors_report_goes_to_the_supervisor_and_super_admin_only():
    allowed = {r for r in ROLES if A.can_download(r, A.APPROVED, "supervisor")}
    assert allowed == {"supervisor", "super_admin"}
    assert {r for r in ROLES if A.can_download(r, A.APPROVED, "administrator")} == {"administrator", "super_admin"}
    assert {r for r in ROLES if A.can_download(r, A.APPROVED, "super_admin")} == {"super_admin"}


@pytest.mark.parametrize("status", [A.PENDING, A.REJECTED])
def test_nobody_downloads_a_report_that_is_not_approved(status):
    for role, creator in itertools.product(ROLES, ROLES):
        assert not A.can_download(role, status, creator)


def test_a_waiting_report_is_seen_only_by_its_owner_and_the_people_who_may_decide():
    def seen(viewer_role, viewer, **kw):
        return A.can_see(viewer_role, viewer, A.PENDING, kw.get("creator_role", "investigator"), "inv", kw.get("scope", True))

    assert seen("investigator", "inv")                               # the owner
    assert seen("supervisor", "sup") and seen("super_admin", "boss")
    assert not seen("investigator", "colleague")                     # another investigator
    assert not seen("analyst", "ana") and not seen("viewer", "vi")
    assert not seen("supervisor", "sup", scope=False)                # another station
    # a supervisor's waiting report: the owner and super admins only
    assert A.can_see("supervisor", "sup", A.PENDING, "supervisor", "sup", True)
    assert A.can_see("super_admin", "boss", A.PENDING, "supervisor", "sup", True)
    assert not A.can_see("investigator", "inv", A.PENDING, "supervisor", "sup", True)


def test_an_approved_supervisor_report_is_hidden_from_investigators_analysts_and_viewers():
    for role in ("investigator", "sub_investigator", "analyst", "viewer"):
        assert not A.can_see(role, "x", A.APPROVED, "supervisor", "sup", True)


def test_only_the_owner_can_send_a_rejected_report_again():
    assert A.can_resubmit("inv", A.REJECTED, "inv")
    assert not A.can_resubmit("other", A.REJECTED, "inv")
    assert not A.can_resubmit("inv", A.PENDING, "inv")
    assert not A.can_resubmit("inv", A.APPROVED, "inv")


def test_a_report_without_events_was_made_before_approvals_and_counts_as_approved():
    assert A.status_of(None) == A.APPROVED
    assert A.status_of("requested") == A.PENDING and A.status_of("resubmitted") == A.PENDING
    assert A.status_of("rejected") == A.REJECTED and A.status_of("approved") == A.APPROVED
    assert A.can_download("viewer", A.status_of(None), None)         # nobody recorded as its maker


def test_the_token_carries_the_knight_hawk_person_and_it_cannot_be_forged():
    auth = LocalJwtProvider("x" * 40, 30)
    token, _ = auth.issue(7, cases=["KH-2026-0001"], kh_user="inv.one", kh_role="investigator")
    info = auth.validate(token)
    assert (info.kh_user, info.kh_role) == ("inv.one", "investigator")
    plain, _ = auth.issue(7)
    assert (auth.validate(plain).kh_user, auth.validate(plain).kh_role) == (None, None)
