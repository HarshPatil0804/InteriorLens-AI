"""Room photograph metadata for the Phase 03D upload response.

Revision ID: 0002_room_photographs
Revises: 0001_foundation
Create Date: 2026-12-29
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_room_photographs"
down_revision = "0001_foundation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("rooms", sa.Column("original_mime_type", sa.String(32), nullable=True))
    op.add_column("rooms", sa.Column("original_size_bytes", sa.Integer(), nullable=True))
    op.add_column("rooms", sa.Column("oriented_file_id", sa.String(32), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("rooms") as batch_op:
        batch_op.drop_column("oriented_file_id")
        batch_op.drop_column("original_size_bytes")
        batch_op.drop_column("original_mime_type")
