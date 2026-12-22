"""Report approvals for CDR and Case Management reports (owner request 2026-12-22).

Revision ID: 0030
Revises: 0029
Create Date: 2026-12-22

IPDR reports already wait for approval (ipdr_alembic 0026, `export_approvals`). CDR reports (analysis and location) and case
reports now follow the same rules (app/ipdr/exports/approval.py) and are listed on the same Report approvals page:

* `report_approvals`: one row per requested report: which module and kind, the case, the report it stands for (`ref_id`: the
  case report export or the CDR location report) or, for a CDR analysis report (made on the fly, never stored by CDR), the
  file itself (`content`), its name, format, SHA-256 and the reason it was asked for. Only the delete columns ever change.
* `report_approval_events`: requested / approved / rejected / resubmitted, append-only (the database refuses UPDATE and DELETE;
  cm_grant_runtime gives the runtime role SELECT and INSERT only, because of the `_permanent` trigger).

A report with no row here was made before this rule and counts as approved, as for IPDR. Additive only: existing tables are untouched.
"""
from alembic import op

revision = "0030"
down_revision = "0029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE report_approvals (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            module VARCHAR(8) NOT NULL CHECK (module IN ('cdr', 'case')),
            report_kind VARCHAR(24) NOT NULL CHECK (report_kind IN ('cdr_analysis', 'cdr_location', 'case_report', 'evidence_register')),
            case_ref VARCHAR(64) NOT NULL,
            ref_id VARCHAR(64),
            file_name VARCHAR(200) NOT NULL,
            format VARCHAR(8) NOT NULL,
            media_type VARCHAR(120) NOT NULL,
            content BYTEA,
            sha256 VARCHAR(64) NOT NULL,
            size_bytes BIGINT NOT NULL,
            row_count INTEGER,
            justification TEXT NOT NULL,
            requested_by VARCHAR(64) NOT NULL,
            requested_role VARCHAR(32),
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            deleted_at TIMESTAMPTZ,
            deleted_by VARCHAR(64),
            delete_reason TEXT
        )
    """)
    op.execute("CREATE INDEX ix_report_approvals_ref ON report_approvals (report_kind, ref_id)")
    op.execute("CREATE INDEX ix_report_approvals_case ON report_approvals (case_ref)")
    op.execute("""
        CREATE TABLE report_approval_events (
            id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            approval_id UUID NOT NULL REFERENCES report_approvals (id),
            event VARCHAR(16) NOT NULL CHECK (event IN ('requested', 'approved', 'rejected', 'resubmitted')),
            kh_user VARCHAR(64),
            kh_role VARCHAR(32),
            reason TEXT,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute("CREATE INDEX ix_report_approval_events_approval ON report_approval_events (approval_id)")
    op.execute("CREATE TRIGGER cm_report_approval_events_permanent BEFORE UPDATE OR DELETE ON report_approval_events "
               "FOR EACH ROW EXECUTE FUNCTION cm_forbid_change()")
    op.execute("SELECT cm_grant_runtime()")


def downgrade() -> None:
    op.execute("DROP TABLE report_approval_events")
    op.execute("DROP TABLE report_approvals")
