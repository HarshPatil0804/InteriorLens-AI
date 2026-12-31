"""Foundational ORM entities authorized by DATA_CONTRACTS.md sections 3.1 and 4.1.

Only project identity, ownership and core room lineage are persisted here.
Contract fields that need approved key management (encrypted client names) or
later phases (masks, variants, jobs) are intentionally absent.
"""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base

SHA256_HEX_CHECK = (
    "{column} = lower({column}) and length({column}) = 64 "
    "and {column} not glob '*[^0-9a-f]*'"
)


def utc_now_iso() -> str:
    """Return the current UTC time as an ISO 8601 string with millisecond precision."""
    now = datetime.now(timezone.utc)
    return f"{now:%Y-%m-%dT%H:%M:%S}.{now.microsecond // 1000:03d}Z"


class Project(Base):
    __tablename__ = "projects"
    __table_args__ = (
        CheckConstraint("length(trim(name)) between 1 and 120", name="name_length"),
        CheckConstraint("length(created_by) between 1 and 128", name="created_by_length"),
        CheckConstraint("status in ('active', 'archived', 'deleted')", name="status_allowed"),
        Index("ix_projects_created_by_status", "created_by", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str | None] = mapped_column(String(2000), nullable=True)
    created_by: Mapped[str] = mapped_column(String(128), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="active", server_default=text("'active'"))
    created_at: Mapped[str] = mapped_column(String(24), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(24), nullable=False)


class Room(Base):
    __tablename__ = "rooms"
    __table_args__ = (
        CheckConstraint("length(trim(name)) between 1 and 120", name="name_length"),
        CheckConstraint("status in ('ready', 'processing', 'failed')", name="status_allowed"),
        CheckConstraint(
            "source_width > 0 and source_height > 0 and width > 0 and height > 0",
            name="positive_dimensions",
        ),
        CheckConstraint(
            SHA256_HEX_CHECK.format(column="original_sha256"),
            name="original_sha256_hex",
        ),
        CheckConstraint(
            SHA256_HEX_CHECK.format(column="oriented_sha256"),
            name="oriented_sha256_hex",
        ),
        CheckConstraint("length(original_file_id) between 1 and 64", name="original_file_id_length"),
        UniqueConstraint("project_id", "id", name="uq_rooms_project_id_id"),
        UniqueConstraint("original_file_id", name="uq_rooms_original_file_id"),
        Index("ix_rooms_project_id_created_at", "project_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    project_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("projects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="processing")
    original_file_id: Mapped[str] = mapped_column(String(64), nullable=False)
    original_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    oriented_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    original_mime_type: Mapped[str | None] = mapped_column(String(32), nullable=True)
    original_size_bytes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    oriented_file_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    source_width: Mapped[int] = mapped_column(Integer, nullable=False)
    source_height: Mapped[int] = mapped_column(Integer, nullable=False)
    width: Mapped[int] = mapped_column(Integer, nullable=False)
    height: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[str] = mapped_column(String(24), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(24), nullable=False)
