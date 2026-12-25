"""attendance links: optional expiry, where the link was made, re-copyable

Revision ID: e7f8a9b0c1d2
Revises: d5e6f7a8b9c0
Create Date: 2026-12-25

* ``expires_at`` becomes nullable — a NULL link never expires (still revocable).
* ``source`` records whether a tenant admin made the link in the dashboard or
  the client app made it through the integration API; ``api_key_id`` names the
  key in the second case.
* ``token_encrypted`` keeps a Fernet copy of the token so the link can be
  copied again later (lookup still uses ``token_hash``). Older links stay NULL.
"""

from __future__ import annotations

import sqlalchemy as sa

from alembic import op

revision = "e7f8a9b0c1d2"
down_revision = "d5e6f7a8b9c0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column("attendance_links", "expires_at", nullable=True)
    op.add_column(
        "attendance_links",
        sa.Column("source", sa.String(length=16), server_default="dashboard", nullable=False),
    )
    op.add_column("attendance_links", sa.Column("api_key_id", sa.String(length=36), nullable=True))
    op.add_column("attendance_links", sa.Column("token_encrypted", sa.String(), nullable=True))
    op.create_foreign_key(
        "fk_attendance_link_api_key",
        "attendance_links",
        "api_keys",
        ["api_key_id"],
        ["id"],
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_attendance_link_api_key", "attendance_links", type_="foreignkey")
    op.drop_column("attendance_links", "token_encrypted")
    op.drop_column("attendance_links", "api_key_id")
    op.drop_column("attendance_links", "source")
    # Permanent links get a far-future date so the NOT NULL can come back.
    op.execute(
        "UPDATE attendance_links SET expires_at = now() + interval '100 years' "
        "WHERE expires_at IS NULL"
    )
    op.alter_column("attendance_links", "expires_at", nullable=False)
