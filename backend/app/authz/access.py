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
from typing import Any
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator
from sqlalchemy import select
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

    @field_validator("name")
    @classmethod
    def _validate_name(cls, value: str) -> str:
        _reject_control(value)
        if not value.strip():
            raise ValueError("blank name")
        return value

    @field_validator("original_file_id")
    @classmethod
    def _validate_file_id(cls, value: str) -> str:
        if _FILE_ID_PATTERN.fullmatch(value) is None:
            raise ValueError("invalid file reference")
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
        select(Project).where(Project.id == project_id, Project.created_by == principal.user_id)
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


def list_projects(session: Session, owner: OwnerContext | None, *, status: str | None = None) -> list[Project]:
    """List only projects owned by the trusted principal."""
    principal = _require_owner(owner)
    _require_transaction(session)
    statement = select(Project).where(Project.created_by == principal.user_id)
    if status is not None:
        if status not in _PROJECT_STATUSES:
            raise InvalidInputError()
        statement = statement.where(Project.status == status)
    statement = statement.order_by(Project.created_at, Project.id)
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
        )
    ).scalar_one_or_none()
    if room is None:
        raise NotFoundError(RESOURCE_NOT_FOUND)
    return room
