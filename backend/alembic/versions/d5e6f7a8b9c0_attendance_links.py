"""attendance_links table + punch provenance; device tokens become opt-in

Revision ID: d5e6f7a8b9c0
Revises: c1d2e3f4a5b6
Create Date: 2026-12-23

Attendance no longer depends on registered kiosk devices:

* ``attendance_links`` — admin-made, expiring, revocable URLs. Anyone in the
  tenant can punch through one (1:N within the tenant).
* A logged-in user can punch for themself (1:1), recorded in
  ``attendance_records.recorded_by``; link punches set ``link_id``.

Device tokens stay available behind ``config.kiosk.device_tokens_enabled``.
It defaults to off, so this migration switches it ON for every tenant that
already has a live device — their installed kiosks keep working.
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "d5e6f7a8b9c0"
down_revision = "c1d2e3f4a5b6"
branch_labels = None
depends_on = None

_FAIL_CLOSED = """
    tenant_id = current_setting('app.current_tenant', true)
    OR current_setting('app.platform_context', true) = 'on'
"""


def _create_links_table() -> None:
    op.create_table(
        "attendance_links",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("tenant_id", sa.String(length=36), nullable=False),
        sa.Column("label", sa.String(length=255), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_by", sa.String(length=36), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.ForeignKeyConstraint(["tenant_id"], ["tenants.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash", name="uq_attendance_link_token_hash"),
    )
    op.create_index("ix_attendance_link_tenant", "attendance_links", ["tenant_id"])
    op.execute("ALTER TABLE attendance_links ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE attendance_links FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY tenant_isolation ON attendance_links "
        f"USING ({_FAIL_CLOSED}) WITH CHECK ({_FAIL_CLOSED})"
    )
    op.execute("GRANT SELECT, INSERT, UPDATE, DELETE ON attendance_links TO netra_app")


def _enable_device_tokens_for_existing_kiosks() -> None:
    op.execute(
        """
        UPDATE tenants t
        SET config = (
            COALESCE(t.config::jsonb, '{}'::jsonb)
            || jsonb_build_object(
                'kiosk',
                COALESCE(t.config::jsonb -> 'kiosk', '{}'::jsonb)
                || '{"device_tokens_enabled": true}'::jsonb
            )
        )::json
        WHERE EXISTS (
            SELECT 1 FROM devices d
            WHERE d.tenant_id = t.id AND d.deleted_at IS NULL AND d.status = 'active'
        )
        """
    )


def upgrade() -> None:
    _create_links_table()
    op.add_column(
        "attendance_records",
        sa.Column(
            "link_id", sa.String(length=36), sa.ForeignKey("attendance_links.id"), nullable=True
        ),
    )
    op.add_column(
        "attendance_records", sa.Column("recorded_by", sa.String(length=36), nullable=True)
    )
    _enable_device_tokens_for_existing_kiosks()


def downgrade() -> None:
    op.drop_column("attendance_records", "recorded_by")
    op.drop_column("attendance_records", "link_id")
    op.execute("DROP POLICY IF EXISTS tenant_isolation ON attendance_links")
    op.drop_index("ix_attendance_link_tenant", table_name="attendance_links")
    op.drop_table("attendance_links")
