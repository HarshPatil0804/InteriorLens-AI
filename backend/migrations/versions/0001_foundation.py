"""Initial foundation tables for projects and rooms.

Revision ID: 0001_foundation
Revises:
Create Date: 2026-12-23
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_foundation"
down_revision = None
branch_labels = None
depends_on = None

SHA256_HEX_CHECK = (
    "{column} = lower({column}) and length({column}) = 64 "
    "and {column} not glob '*[^0-9a-f]*'"
)


def upgrade() -> None:
    op.create_table(
        "projects",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("description", sa.String(2000), nullable=True),
        sa.Column("created_by", sa.String(128), nullable=False),
        sa.Column("status", sa.String(16), server_default=sa.text("'active'"), nullable=False),
        sa.Column("created_at", sa.String(24), nullable=False),
        sa.Column("updated_at", sa.String(24), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_projects"),
        sa.CheckConstraint("length(trim(name)) between 1 and 120", name="ck_projects_name_length"),
        sa.CheckConstraint("length(created_by) between 1 and 128", name="ck_projects_created_by_length"),
        sa.CheckConstraint("status in ('active', 'archived', 'deleted')", name="ck_projects_status_allowed"),
    )
    op.create_index("ix_projects_created_by_status", "projects", ["created_by", "status"], unique=False)

    op.create_table(
        "rooms",
        sa.Column("id", sa.String(36), nullable=False),
        sa.Column("project_id", sa.String(36), nullable=False),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("original_file_id", sa.String(64), nullable=False),
        sa.Column("original_sha256", sa.String(64), nullable=False),
        sa.Column("oriented_sha256", sa.String(64), nullable=False),
        sa.Column("source_width", sa.Integer(), nullable=False),
        sa.Column("source_height", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.String(24), nullable=False),
        sa.Column("updated_at", sa.String(24), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_rooms"),
        sa.ForeignKeyConstraint(
            ["project_id"],
            ["projects.id"],
            name="fk_rooms_project_id_projects",
            ondelete="RESTRICT",
        ),
        sa.UniqueConstraint("project_id", "id", name="uq_rooms_project_id_id"),
        sa.UniqueConstraint("original_file_id", name="uq_rooms_original_file_id"),
        sa.CheckConstraint("length(trim(name)) between 1 and 120", name="ck_rooms_name_length"),
        sa.CheckConstraint("status in ('ready', 'processing', 'failed')", name="ck_rooms_status_allowed"),
        sa.CheckConstraint(
            "source_width > 0 and source_height > 0 and width > 0 and height > 0",
            name="ck_rooms_positive_dimensions",
        ),
        sa.CheckConstraint(
            SHA256_HEX_CHECK.format(column="original_sha256"),
            name="ck_rooms_original_sha256_hex",
        ),
        sa.CheckConstraint(
            SHA256_HEX_CHECK.format(column="oriented_sha256"),
            name="ck_rooms_oriented_sha256_hex",
        ),
        sa.CheckConstraint("length(original_file_id) between 1 and 64", name="ck_rooms_original_file_id_length"),
    )
    op.create_index("ix_rooms_project_id_created_at", "rooms", ["project_id", "created_at"], unique=False)

    # Ownership and lineage columns are write-once at the database level.
    op.execute(
        """
        CREATE TRIGGER trg_projects_immutable_identity
        BEFORE UPDATE OF id, created_by, created_at ON projects
        FOR EACH ROW
        WHEN OLD.id <> NEW.id OR OLD.created_by <> NEW.created_by OR OLD.created_at <> NEW.created_at
        BEGIN
            SELECT RAISE(ABORT, 'immutable project identity');
        END
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_rooms_immutable_identity
        BEFORE UPDATE OF id, project_id, original_file_id, original_sha256, created_at ON rooms
        FOR EACH ROW
        WHEN OLD.id <> NEW.id
            OR OLD.project_id <> NEW.project_id
            OR OLD.original_file_id <> NEW.original_file_id
            OR OLD.original_sha256 <> NEW.original_sha256
            OR OLD.created_at <> NEW.created_at
        BEGIN
            SELECT RAISE(ABORT, 'immutable room identity');
        END
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_rooms_immutable_identity")
    op.execute("DROP TRIGGER IF EXISTS trg_projects_immutable_identity")
    op.drop_index("ix_rooms_project_id_created_at", table_name="rooms")
    op.drop_table("rooms")
    op.drop_index("ix_projects_created_by_status", table_name="projects")
    op.drop_table("projects")
