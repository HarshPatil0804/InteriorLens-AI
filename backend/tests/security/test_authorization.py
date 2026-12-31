"""Authorization isolation matrix: two synthetic owners and scoped projects."""

from __future__ import annotations

import secrets
from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.authz.access import (
    create_project,
    create_room,
    get_project,
    get_room,
    list_projects,
    rename_project,
    require_project_access,
)
from backend.app.authz.context import OwnerContext, UnconfiguredAuthenticator, require_owner
from backend.app.authz.errors import InvalidInputError, NotFoundError, UnauthenticatedError
from backend.app.db.session import Database
from backend.app.main import create_app


def _room_payload() -> dict[str, object]:
    return {
        "name": "Synthetic room",
        "original_file_id": secrets.token_hex(16),
        "original_sha256": "a" * 64,
        "oriented_sha256": "b" * 64,
        "source_width": 1200,
        "source_height": 900,
        "width": 1200,
        "height": 900,
    }


@pytest.fixture
def seeded(database: Database, owner_a: OwnerContext, owner_b: OwnerContext) -> dict[str, object]:
    with database.transaction() as session:
        project_a1 = create_project(session, owner_a, {"name": "Owner A one"}).id
        project_a2 = create_project(session, owner_a, {"name": "Owner A two"}).id
        project_b1 = create_project(session, owner_b, {"name": "Owner B one"}).id
    with database.transaction() as session:
        room_a1 = create_room(session, owner_a, project_a1, _room_payload()).id
    with database.transaction() as session:
        room_b1 = create_room(session, owner_b, project_b1, _room_payload()).id
    return {
        "project_a1": project_a1,
        "project_a2": project_a2,
        "project_b1": project_b1,
        "room_a1": room_a1,
        "room_b1": room_b1,
    }


def test_authorized_owner_access_succeeds(database: Database, owner_a: OwnerContext, seeded: dict[str, object]) -> None:
    with database.transaction() as session:
        project = get_project(session, owner_a, seeded["project_a1"])
        assert project.created_by == owner_a.user_id
        room = get_room(session, owner_a, seeded["project_a1"], seeded["room_a1"])
        assert room.project_id == seeded["project_a1"]
        projects = list_projects(session, owner_a)
        assert {item.id for item in projects} == {seeded["project_a1"], seeded["project_a2"]}
        assert require_project_access(session, owner_a, seeded["project_a2"]).id == seeded["project_a2"]
        renamed = rename_project(session, owner_a, seeded["project_a2"], {"name": "Renamed"})
        assert renamed.name == "Renamed"


def test_cross_project_access_is_hidden(database: Database, owner_a: OwnerContext, owner_b: OwnerContext, seeded: dict[str, object]) -> None:
    with database.transaction() as session:
        with pytest.raises(NotFoundError):
            get_project(session, owner_a, seeded["project_b1"])
        with pytest.raises(NotFoundError):
            require_project_access(session, owner_a, seeded["project_b1"])
        with pytest.raises(NotFoundError):
            get_room(session, owner_a, seeded["project_a1"], seeded["room_b1"])
        with pytest.raises(NotFoundError):
            get_room(session, owner_a, seeded["project_b1"], seeded["room_a1"])
        with pytest.raises(NotFoundError):
            get_room(session, owner_a, seeded["project_a1"], "not-a-real-room")
        with pytest.raises(NotFoundError):
            rename_project(session, owner_a, seeded["project_b1"], {"name": "Stolen"})
        with pytest.raises(NotFoundError):
            create_room(session, owner_a, seeded["project_b1"], _room_payload())
    with database.session() as session:
        project = session.execute(text("SELECT name, created_by, updated_at FROM projects WHERE id = :id"), {"id": seeded["project_b1"]}).one()
        assert project.name == "Owner B one"
        assert project.created_by == owner_b.user_id
        assert session.execute(text("SELECT count(*) FROM rooms")).scalar_one() == 2


def test_missing_and_foreign_resources_are_indistinguishable(database: Database, owner_a: OwnerContext, seeded: dict[str, object]) -> None:
    missing_id = str(uuid4())
    with database.transaction() as session:
        with pytest.raises(NotFoundError) as foreign_project:
            get_project(session, owner_a, seeded["project_b1"])
    with database.transaction() as session:
        with pytest.raises(NotFoundError) as missing_project:
            get_project(session, owner_a, missing_id)
    foreign = foreign_project.value
    missing = missing_project.value
    assert type(foreign) is type(missing)
    assert foreign.status_code == missing.status_code == 404
    assert foreign.code == missing.code == "NOT_FOUND"
    assert str(foreign) == str(missing) == "Resource not found."
    assert foreign.to_payload("same-correlation-id") == missing.to_payload("same-correlation-id")
    assert set(foreign.to_payload("x")["error"]) == {"code", "message", "correlationId", "recoverable"}

    with database.transaction() as session:
        with pytest.raises(NotFoundError) as foreign_room:
            get_room(session, owner_a, seeded["project_b1"], seeded["room_b1"])
    with database.transaction() as session:
        with pytest.raises(NotFoundError) as missing_room:
            get_room(session, owner_a, seeded["project_b1"], str(uuid4()))
    assert foreign_room.value.to_payload("id") == missing_room.value.to_payload("id")


def test_client_supplied_owner_fields_are_rejected(database: Database, owner_a: OwnerContext) -> None:
    with database.transaction() as session:
        for payload in (
            {"name": "Spoof", "created_by": "synthetic-owner-b"},
            {"name": "Spoof", "createdBy": "synthetic-owner-b"},
            {"name": "Spoof", "owner_id": "synthetic-owner-b"},
            {"name": "Spoof", "user_id": "synthetic-owner-b"},
            {"name": " ", "created_by": "synthetic-owner-b"},
            {"name": "Spoof", "unknown": True},
        ):
            with pytest.raises(InvalidInputError):
                create_project(session, owner_a, payload)
    with database.session() as session:
        assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 0


def test_unauthenticated_access_fails_closed(database: Database, owner_a: OwnerContext, seeded: dict[str, object]) -> None:
    with pytest.raises(UnauthenticatedError):
        require_owner(UnconfiguredAuthenticator(), object())
    with pytest.raises(UnauthenticatedError):
        require_owner(None, object())
    with database.transaction() as session:
        for spoofed_owner in (None, {"user_id": owner_a.user_id}, owner_a.user_id, {"identity_source": "trusted-session"}):
            with pytest.raises(UnauthenticatedError):
                get_project(session, spoofed_owner, seeded["project_a1"])  # type: ignore[arg-type]
            with pytest.raises(UnauthenticatedError):
                list_projects(session, spoofed_owner)  # type: ignore[arg-type]
            with pytest.raises(UnauthenticatedError):
                create_project(session, spoofed_owner, {"name": "Anon"})  # type: ignore[arg-type]
    with database.session() as session:
        assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 3


def test_owner_context_validation() -> None:
    with pytest.raises(ValueError):
        OwnerContext("", "test-identity")
    with pytest.raises(ValueError):
        OwnerContext("bad id with spaces", "test-identity")
    with pytest.raises(ValueError):
        OwnerContext("owner-a", "client-claimed")  # type: ignore[arg-type]


def test_service_requires_explicit_transaction(database: Database, owner_a: OwnerContext, seeded: dict[str, object]) -> None:
    with database.session() as session:
        with pytest.raises(RuntimeError, match="explicit transaction"):
            get_project(session, owner_a, seeded["project_a1"])


def test_unauthorized_attempts_leave_no_state_changes(database: Database, owner_a: OwnerContext, owner_b: OwnerContext, seeded: dict[str, object]) -> None:
    def snapshot() -> tuple[list[tuple], list[tuple]]:
        with database.session() as session:
            projects = session.execute(text("SELECT id, name, description, created_by, status, created_at, updated_at FROM projects ORDER BY id")).all()
            rooms = session.execute(text("SELECT id, project_id, name, original_file_id FROM rooms ORDER BY id")).all()
        return [tuple(row) for row in projects], [tuple(row) for row in rooms]

    before = snapshot()
    with pytest.raises(NotFoundError):
        with database.transaction() as session:
            create_room(session, owner_a, seeded["project_b1"], _room_payload())
    with pytest.raises(NotFoundError):
        with database.transaction() as session:
            rename_project(session, owner_a, seeded["project_b1"], {"name": "Changed"})
    with pytest.raises(NotFoundError):
        with database.transaction() as session:
            rename_project(session, owner_b, seeded["project_a1"], {"name": "Changed"})
    assert snapshot() == before


def test_database_rejects_owner_change(database: Database, owner_b: OwnerContext, seeded: dict[str, object]) -> None:
    with pytest.raises(IntegrityError):
        with database.transaction() as session:
            session.execute(
                text("UPDATE projects SET created_by = :owner WHERE id = :id"),
                {"owner": owner_b.user_id, "id": seeded["project_a1"]},
            )


def test_error_payload_matches_contract_shape() -> None:
    error = InvalidInputError()
    payload = error.to_payload("cid-123")
    assert payload == {
        "error": {
            "code": "INVALID_REQUEST",
            "message": "Invalid request.",
            "correlationId": "cid-123",
            "recoverable": True,
        }
    }
    assert UnauthenticatedError().status_code == 401
    assert NotFoundError().status_code == 404


def test_application_exposes_only_approved_routes() -> None:
    app = create_app()
    paths = {getattr(route, "path", None) for route in app.routes}
    assert paths == {
        "/health", "/auth/me", "/projects", "/projects/{projectId}",
        "/projects/{projectId}/rooms",
        "/projects/{projectId}/rooms/{roomId}/preview",
    }
    assert app.openapi_url is None and app.docs_url is None and app.redoc_url is None
