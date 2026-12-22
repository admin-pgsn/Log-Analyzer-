"""Report approval (owner request 2026-12-17): an investigator's report is requested, then approved by a supervisor or
super admin before it can be downloaded; a supervisor's report is approved by a super admin.

* ``export_approvals``: an append-only list of events (requested, approved, rejected, resubmitted) per export, with the
  Knight Hawk username and role of the person and a reason. The latest event is the report's status. The ``exports``
  table itself stays untouched (it is append-only), so reports made before this migration have no events: they count
  as approved.

Revision ID: 0026_export_approval
Revises: 0025_allow_same_file_in_cases
Create Date: 2026-12-17
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import context, op
from sqlalchemy.dialects.postgresql import UUID

revision = "0026_export_approval"
down_revision = "0025_allow_same_file_in_cases"
branch_labels = None
depends_on = None

EVENTS = ("requested", "approved", "rejected", "resubmitted")


def upgrade() -> None:
    role = context.config.attributes["ipdr_app_role"]
    op.create_table(
        "export_approvals",
        sa.Column("id", sa.BigInteger, sa.Identity(always=False), nullable=False),
        sa.Column("export_id", UUID(as_uuid=True), nullable=False),
        sa.Column("event", sa.String(16), nullable=False),
        sa.Column("kh_user", sa.String(64), nullable=False),
        sa.Column("kh_role", sa.String(32), nullable=False),
        sa.Column("reason", sa.Text),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_export_approvals")),
        sa.ForeignKeyConstraint(["export_id"], ["exports.id"], name=op.f("fk_export_approvals_export_id")),
        sa.CheckConstraint("event IN " + str(EVENTS), name=op.f("ck_export_approvals_event")),
    )
    op.create_index("ix_export_approvals_export_id", "export_approvals", ["export_id"])
    op.execute(
        "CREATE TRIGGER trg_export_approvals_append_only BEFORE UPDATE OR DELETE ON export_approvals FOR EACH ROW "
        "EXECUTE FUNCTION ipdr_reject_modification('export approval events are append-only')"
    )
    op.execute(f'GRANT SELECT, INSERT ON TABLE export_approvals TO "{role}"')


def downgrade() -> None:
    op.drop_table("export_approvals")
