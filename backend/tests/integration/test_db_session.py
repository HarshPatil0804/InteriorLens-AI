"""Session lifecycle, transactions, parameterized queries and database isolation."""

from __future__ import annotations

from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from backend.app.authz.access import create_project, create_room, get_project
from backend.app.authz.context import OwnerContext
from backend.app.db.config import DatabaseSettings, load_database_settings
from backend.app.db.migrate import upgrade_database
from backend.app.db.session import Database


def _room_payload(file_id: str) -> dict[str, object]:
    return {
        "name": "Living room",
        "original_file_id": file_id,
        "original_sha256": "a" * 64,
        "oriented_sha256": "b" * 64,
        "source_width": 4000,
        "source_height": 3000,
        "width": 4000,
        "height": 3000,
    }


def test_connection_pragmas(database: Database) -> None:
    with database.session() as session:
        assert session.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
        assert session.execute(text("PRAGMA busy_timeout")).scalar_one() == 5000
        assert session.execute(text("PRAGMA journal_mode")).scalar_one().lower() == "wal"


def test_transaction_commit_and_rollback(database: Database, owner_a: OwnerContext) -> None:
    with database.transaction() as session:
        created = create_project(session, owner_a, {"name": "Committed"})
        project_id = created.id
    with database.transaction() as session:
        assert get_project(session, owner_a, project_id).name == "Committed"

    with pytest.raises(RuntimeError, match="forced failure"):
        with database.transaction() as session:
            create_project(session, owner_a, {"name": "Rolled back"})
            raise RuntimeError("forced failure")
    with database.session() as session:
        names = [row[0] for row in session.execute(text("SELECT name FROM projects")).all()]
    assert names == ["Committed"]


def test_session_cleanup_releases_connections(database: Database) -> None:
    assert database.engine.pool.checkedout() == 0
    with database.transaction() as session:
        assert session.execute(text("SELECT 1")).scalar_one() == 1
        assert database.engine.pool.checkedout() == 1
    assert database.engine.pool.checkedout() == 0
    with pytest.raises(ValueError):
        with database.session() as session:
            raise ValueError("bad")
    assert database.engine.pool.checkedout() == 0


def test_constraint_failure_rolls_back_whole_transaction(database: Database, owner_a: OwnerContext) -> None:
    payload = _room_payload("d" * 32)
    with database.transaction() as session:
        project = create_project(session, owner_a, {"name": "Atomic"})
        project_id = project.id
        create_room(session, owner_a, project_id, payload)
    with pytest.raises(IntegrityError):
        with database.transaction() as session:
            create_project(session, owner_a, {"name": "Should roll back"})
            create_room(session, owner_a, project_id, payload)
    with database.session() as session:
        assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 1
        assert session.execute(text("SELECT count(*) FROM rooms")).scalar_one() == 1


def test_parameterized_queries_treat_input_as_data(database: Database, owner_a: OwnerContext) -> None:
    hostile_name = "x'); DROP TABLE projects; --"
    hostile_id = "' OR '1'='1"
    with database.transaction() as session:
        project = create_project(session, owner_a, {"name": hostile_name})
        project_id = project.id
    with database.session() as session:
        assert session.execute(text("SELECT name FROM projects WHERE id = :id"), {"id": project_id}).scalar_one() == hostile_name
        assert session.execute(text("SELECT count(*) FROM projects WHERE id = :id"), {"id": hostile_id}).scalar_one() == 0
    with pytest.raises(Exception) as excinfo:
        with database.transaction() as session:
            get_project(session, owner_a, hostile_id)
    assert excinfo.value.status_code == 404  # type: ignore[attr-defined]


def test_test_database_is_separate_from_development(test_db_settings: DatabaseSettings, tmp_path: Path) -> None:
    development = load_database_settings(
        "development",
        environ={"INTERIORLENS_DATABASE_PATH": str(tmp_path / "storage" / "dev.db")},
        project_root=tmp_path,
    )
    assert test_db_settings.environment == "test"
    assert test_db_settings.path != development.path
    assert not development.path.exists()


def test_two_test_databases_are_isolated(tmp_path: Path, owner_a: OwnerContext) -> None:
    first_settings = DatabaseSettings(environment="test", path=(tmp_path / "first.db").resolve())
    second_settings = DatabaseSettings(environment="test", path=(tmp_path / "second.db").resolve())
    upgrade_database(first_settings)
    upgrade_database(second_settings)
    first, second = Database(first_settings), Database(second_settings)
    try:
        with first.transaction() as session:
            create_project(session, owner_a, {"name": "First only"})
        with second.session() as session:
            assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 0
    finally:
        first.dispose()
        second.dispose()


def test_wal_allows_reader_during_write_transaction(database: Database, owner_a: OwnerContext) -> None:
    with database.engine.connect() as writer:
        transaction = writer.begin()
        try:
            writer.execute(
                text(
                    "INSERT INTO projects (id, name, created_by, status, created_at, updated_at) "
                    "VALUES ('p-wal', 'Pending', 'owner-a', 'active', 't', 't')"
                )
            )
            with database.engine.connect() as reader:
                assert reader.execute(text("SELECT count(*) FROM projects")).scalar_one() == 0
            transaction.commit()
        finally:
            if transaction.is_active:
                transaction.rollback()
    with database.session() as session:
        assert session.execute(text("SELECT count(*) FROM projects")).scalar_one() == 1
