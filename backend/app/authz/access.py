"""Transaction-scoped, fail-closed project and room access primitives.

All functions require an OwnerContext and an explicitly opened transaction.
Owner identifiers come only from the trusted context, never from payloads.

Room creation accepts the original file reference and digests from its input.
The HTTP layer must build that input from trusted server-side storage results,
never from a client payload.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db.models import Project, Room, utc_now_iso
from .context import OwnerContext
from .errors import InvalidInputError, NotFoundError, UnauthenticatedError

RESOURCE_NOT_FOUND = "Resource not found."
_FILE_ID_PATTERN = re.compile(r"[0-9a-f]{32}")
_SHA256_PATTERN = re.compile(r"[0-9a-f]{64}")
_PROJECT_STATUSES = frozenset({"active", "archived", "deleted"})
_ROOM_STATUSES = frozenset({"ready", "processing", "failed"})


def _reject_control(value: str, *, allow_newline: bool = False) -> str:
    for char in value:
        code = ord(char)
        if code < 32 and not (allow_newline and char in "\n\r\t"):
            raise ValueError("control character")
        if code == 127:
            raise ValueError("control character")
    return value


class CreateProjectInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        _reject_control(value)
        if not value.strip():
            raise ValueError("blank name")
        return value

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        if value is not None:
            _reject_control(value, allow_newline=True)
        return value


class RenameProjectInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        _reject_control(value)
        if not value.strip():
            raise ValueError("blank name")
        return value


class UpdateProjectInput(BaseModel):
    """PATCH /projects/{projectId} fields implemented in Phase 03B.2 (contract 3.0.0).

    clientName is deferred until PB-13 encryption and key management exist.
    tags are deferred to a later approved scope. Both are rejected as unknown fields.
    Deletion uses DELETE, so status accepts only active or archived.
    """

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    status: Literal["active", "archived"] | None = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str | None) -> str | None:
        if value is not None:
            _reject_control(value)
            if not value.strip():
                raise ValueError("blank name")
        return value

    @field_validator("description")
    @classmethod
    def _validate_description(cls, value: str | None) -> str | None:
        if value is not None:
            _reject_control(value, allow_newline=True)
        return value

    @model_validator(mode="after")
    def _require_supported_change(self) -> "UpdateProjectInput":
        if not self.model_fields_set:
            raise ValueError("no supported fields")
        if "name" in self.model_fields_set and self.name is None:
            raise ValueError("name cannot be null")
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("status cannot be null")
        return self


class CreateRoomInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    original_file_id: str
    original_sha256: str
    oriented_sha256: str
    source_width: int = Field(gt=0, le=100_000)
    source_height: int = Field(gt=0, le=100_000)
    width: int = Field(gt=0, le=100_000)
    height: int = Field(gt=0, le=100_000)
    original_mime_type: str | None = None
    original_size_bytes: int | None = Field(default=None, gt=0, le=50_000_000)
    oriented_file_id: str | None = None

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        _reject_control(value)
        if not value.strip():
            raise ValueError("blank name")
        return value

    @field_validator("original_file_id", "oriented_file_id")
    @classmethod
    def _validate_file_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if _FILE_ID_PATTERN.fullmatch(value) is None:
            raise ValueError("invalid file reference")
        return value

    @field_validator("original_mime_type")
    @classmethod
    def _validate_mime(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if value not in ("image/jpeg", "image/png", "image/webp"):
            raise ValueError("unsupported image type")
        return value

    @field_validator("original_sha256", "oriented_sha256")
    @classmethod
    def _validate_digest(cls, value: str) -> str:
        if _SHA256_PATTERN.fullmatch(value) is None:
            raise ValueError("invalid digest")
        return value


def _require_owner(owner: object) -> OwnerContext:
    if not isinstance(owner, OwnerContext):
        raise UnauthenticatedError()
    return owner


def _require_transaction(session: Session) -> None:
    if not session.in_transaction():
        raise RuntimeError("Authorization requires an explicit transaction.")


def _parse_input(model: type[BaseModel], payload: object) -> Any:
    if not isinstance(payload, Mapping):
        raise InvalidInputError()
    try:
        return model.model_validate(dict(payload))
    except ValidationError:
        raise InvalidInputError() from None


def _scoped_project(session: Session, principal: OwnerContext, project_id: object) -> Project:
    if not isinstance(project_id, str) or not project_id:
        raise NotFoundError(RESOURCE_NOT_FOUND)
    project = session.execute(
        select(Project).where(
            Project.id == project_id,
            Project.created_by == principal.user_id,
            Project.status != "deleted",
        )
    ).scalar_one_or_none()
    if project is None:
        raise NotFoundError(RESOURCE_NOT_FOUND)
    return project


def require_project_access(session: Session, owner: OwnerContext | None, project_id: object) -> Project:
    """Return the project only when the trusted owner owns it, inside a transaction."""
    principal = _require_owner(owner)
    _require_transaction(session)
    return _scoped_project(session, principal, project_id)


def create_project(session: Session, owner: OwnerContext | None, payload: Mapping[str, Any]) -> Project:
    """Create a project owned by the trusted principal. Rejects owner fields in payload."""
    principal = _require_owner(owner)
    _require_transaction(session)
    data = _parse_input(CreateProjectInput, payload)
    now = utc_now_iso()
    project = Project(
        id=str(uuid4()),
        name=data.name,
        description=data.description,
        created_by=principal.user_id,
        status="active",
        created_at=now,
        updated_at=now,
    )
    session.add(project)
    session.flush()
    return project


def get_project(session: Session, owner: OwnerContext | None, project_id: object) -> Project:
    return require_project_access(session, owner, project_id)


def _search_conditions(status: str | None, search: str | None) -> list[Any]:
    conditions: list[Any] = []
    if status is not None:
        if status not in _PROJECT_STATUSES:
            raise InvalidInputError()
        conditions.append(Project.status == status)
    if search is not None:
        if not isinstance(search, str) or len(search) > 200:
            raise InvalidInputError()
        if any(ord(char) < 32 or ord(char) == 127 for char in search):
            raise InvalidInputError()
        if search:
            escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append(Project.name.ilike(f"%{escaped}%", escape="\\"))
    return conditions


def count_projects(
    session: Session,
    owner: OwnerContext | None,
    *,
    status: str | None = None,
    search: str | None = None,
) -> int:
    """Count only projects owned by the trusted principal with the same filters as list_projects."""
    principal = _require_owner(owner)
    _require_transaction(session)
    statement = select(func.count(Project.id)).where(
        Project.created_by == principal.user_id,
        Project.status != "deleted",
        *_search_conditions(status, search),
    )
    return int(session.execute(statement).scalar_one())


def list_projects(
    session: Session,
    owner: OwnerContext | None,
    *,
    status: str | None = None,
    search: str | None = None,
    sort_by: str = "created_at",
    sort_order: str = "asc",
    limit: int | None = None,
    offset: int = 0,
) -> list[Project]:
    """List only projects owned by the trusted principal. Deleted projects stay revoked."""
    principal = _require_owner(owner)
    _require_transaction(session)
    if isinstance(offset, bool) or not isinstance(offset, int) or not 0 <= offset <= 100_000_000:
        raise InvalidInputError()
    if limit is not None and (
        isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= 100
    ):
        raise InvalidInputError()
    statement = select(Project).where(
        Project.created_by == principal.user_id,
        Project.status != "deleted",
        *_search_conditions(status, search),
    )
    columns = {
        "created_at": Project.created_at,
        "updated_at": Project.updated_at,
        "name": func.lower(Project.name),
    }
    if sort_by not in columns or sort_order not in ("asc", "desc"):
        raise InvalidInputError()
    column = columns[sort_by]
    ordering = column.desc() if sort_order == "desc" else column.asc()
    statement = statement.order_by(ordering, Project.id.asc())
    if limit is not None:
        statement = statement.limit(limit).offset(offset)
    return list(session.execute(statement).scalars().all())


def rename_project(session: Session, owner: OwnerContext | None, project_id: object, payload: Mapping[str, Any]) -> Project:
    principal = _require_owner(owner)
    _require_transaction(session)
    project = _scoped_project(session, principal, project_id)
    data = _parse_input(RenameProjectInput, payload)
    project.name = data.name
    project.updated_at = utc_now_iso()
    session.flush()
    return project


def update_project(
    session: Session,
    owner: OwnerContext | None,
    project_id: object,
    payload: Mapping[str, Any],
) -> Project:
    """Apply supported PATCH fields to a project owned by the trusted principal."""
    principal = _require_owner(owner)
    _require_transaction(session)
    project = _scoped_project(session, principal, project_id)
    data = _parse_input(UpdateProjectInput, payload)
    if "name" in data.model_fields_set:
        project.name = data.name
    if "description" in data.model_fields_set:
        project.description = data.description
    if "status" in data.model_fields_set:
        project.status = data.status
    project.updated_at = utc_now_iso()
    session.flush()
    return project


def delete_project(session: Session, owner: OwnerContext | None, project_id: object) -> Project:
    """Revoke owner access by soft-deleting the project. Private rows stay hidden."""
    principal = _require_owner(owner)
    _require_transaction(session)
    project = _scoped_project(session, principal, project_id)
    project.status = "deleted"
    project.updated_at = utc_now_iso()
    session.flush()
    return project


def list_rooms(session: Session, owner: OwnerContext | None, project_id: object) -> list[Room]:
    """List rooms only inside a project owned by the trusted principal."""
    principal = _require_owner(owner)
    _require_transaction(session)
    project = _scoped_project(session, principal, project_id)
    statement = select(Room).where(Room.project_id == project.id).order_by(Room.created_at, Room.id)
    return list(session.execute(statement).scalars().all())


def create_room(session: Session, owner: OwnerContext | None, project_id: object, payload: Mapping[str, Any]) -> Room:
    """Create a room only inside a project owned by the trusted principal."""
    principal = _require_owner(owner)
    _require_transaction(session)
    project = _scoped_project(session, principal, project_id)
    data = _parse_input(CreateRoomInput, payload)
    now = utc_now_iso()
    room = Room(
        id=str(uuid4()),
        project_id=project.id,
        name=data.name,
        status="processing",
        original_file_id=data.original_file_id,
        original_sha256=data.original_sha256,
        oriented_sha256=data.oriented_sha256,
        original_mime_type=data.original_mime_type,
        original_size_bytes=data.original_size_bytes,
        oriented_file_id=data.oriented_file_id,
        source_width=data.source_width,
        source_height=data.source_height,
        width=data.width,
        height=data.height,
        created_at=now,
        updated_at=now,
    )
    session.add(room)
    session.flush()
    return room


def get_room(session: Session, owner: OwnerContext | None, project_id: object, room_id: object) -> Room:
    """Resolve a room only through its project and trusted ownership."""
    principal = _require_owner(owner)
    _require_transaction(session)
    if not isinstance(project_id, str) or not project_id or not isinstance(room_id, str) or not room_id:
        raise NotFoundError(RESOURCE_NOT_FOUND)
    room = session.execute(
        select(Room)
        .join(Project, Room.project_id == Project.id)
        .where(
            Room.id == room_id,
            Room.project_id == project_id,
            Project.created_by == principal.user_id,
            Project.status != "deleted",
        )
    ).scalar_one_or_none()
    if room is None:
        raise NotFoundError(RESOURCE_NOT_FOUND)
    return room
