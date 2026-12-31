"""Migration reproducibility, constraints and failure rollback on disposable databases."""

from __future__ import annotations

import shutil
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from backend.app.db.base import Base
from backend.app.db.config import DatabaseSettings, PROJECT_ROOT
from backend.app.db.engine import create_database_engine
from backend.app.db.migrate import (
    MIGRATIONS_DIR,
    alembic_config,
    current_revision,
    downgrade_database,
    upgrade_database,
)

SHA_A = "a" * 64
SHA_B = "b" * 64


def _tables(settings: DatabaseSettings) -> set[str]:
    engine = create_database_engine(settings)
    try:
        return set(inspect(engine).get_table_names())
    finally:
        engine.dispose()


def _insert_project(connection, project_id: str = "p1", *, created_by: str = "owner-a", status: str = "active", name: str = "Room plan") -> None:
    connection.execute(
        text(
            "INSERT INTO projects (id, name, description, created_by, status, created_at, updated_at) "
            "VALUES (:id, :name, NULL, :created_by, :status, :now, :now)"
        ),
        {"id": project_id, "name": name, "created_by": created_by, "status": status, "now": "2026-12-23T00:00:00.000Z"},
    )


def _insert_room(
    connection,
    room_id: str = "r1",
    *,
    project_id: str = "p1",
    file_id: str = "f" * 32,
    original_sha: str = SHA_A,
    oriented_sha: str = SHA_B,
) -> None:
    connection.execute(
        text(
            "INSERT INTO rooms (id, project_id, name, status, original_file_id, original_sha256, oriented_sha256, "
            "source_width, source_height, width, height, created_at, updated_at) VALUES "
            "(:id, :project_id, 'Living room', 'processing', :file_id, :original_sha, :oriented_sha, "
            "4000, 3000, 4000, 3000, :now, :now)"
        ),
        {
            "id": room_id,
            "project_id": project_id,
            "file_id": file_id,
            "original_sha": original_sha,
            "oriented_sha": oriented_sha,
            "now": "2026-12-23T00:00:00.000Z",
        },
    )


def test_fresh_upgrade_creates_schema_and_revision_tracking(test_db_settings: DatabaseSettings) -> None:
    assert current_revision(test_db_settings) is None
    upgrade_database(test_db_settings)
    assert _tables(test_db_settings) == {"projects", "rooms", "alembic_version"}
    assert current_revision(test_db_settings) == "0002_room_photographs"
    head = PROJECT_ROOT / "backend" / "migrations" / "versions" / "0002_room_photographs.py"
    assert head.is_file()


def test_repeated_upgrade_is_a_noop(test_db_settings: DatabaseSettings) -> None:
    upgrade_database(test_db_settings)
    engine = create_database_engine(test_db_settings)
    try:
        with engine.begin() as connection:
            _insert_project(connection)
    finally:
        engine.dispose()
    upgrade_database(test_db_settings)
    upgrade_database(test_db_settings)
    assert current_revision(test_db_settings) == "0002_room_photographs"
    engine = create_database_engine(test_db_settings)
    try:
        with engine.connect() as connection:
            assert connection.execute(text("SELECT count(*) FROM projects")).scalar_one() == 1
    finally:
        engine.dispose()


def test_orm_metadata_matches_migrated_schema(test_db_settings: DatabaseSettings) -> None:
    upgrade_database(test_db_settings)
    engine = create_database_engine(test_db_settings)
    try:
        with engine.connect() as connection:
            context = MigrationContext.configure(connection)
            assert compare_metadata(context, Base.metadata) == []
    finally:
        engine.dispose()


def test_constraints_foreign_keys_and_triggers(test_db_settings: DatabaseSettings) -> None:
    upgrade_database(test_db_settings)
    engine = create_database_engine(test_db_settings)
    try:
        with engine.begin() as connection:
            _insert_project(connection)
            _insert_room(connection)

        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                _insert_project(connection, "p2", status="unknown")
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                _insert_project(connection, "p3", name="   ")
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                _insert_room(connection, "r2", project_id="missing", file_id="1" * 32)
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                _insert_room(connection, "r3", file_id="2" * 32, original_sha="not-a-digest")
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                _insert_room(connection, "r4", file_id="f" * 32)
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("DELETE FROM projects WHERE id = 'p1'"))
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("UPDATE projects SET created_by = 'owner-b' WHERE id = 'p1'"))
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("UPDATE rooms SET original_sha256 = :sha WHERE id = 'r1'"), {"sha": "c" * 64})
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("UPDATE rooms SET original_file_id = :fid WHERE id = 'r1'"), {"fid": "e" * 32})
        with pytest.raises(IntegrityError):
            with engine.begin() as connection:
                connection.execute(text("UPDATE rooms SET project_id = 'other' WHERE id = 'r1'"))

        with engine.connect() as connection:
            assert connection.execute(text("SELECT created_by FROM projects WHERE id = 'p1'")).scalar_one() == "owner-a"
            assert connection.execute(text("SELECT original_sha256 FROM rooms WHERE id = 'r1'")).scalar_one() == SHA_A
            assert connection.execute(text("PRAGMA foreign_keys")).scalar_one() == 1
    finally:
        engine.dispose()


def test_downgrade_and_reupgrade(test_db_settings: DatabaseSettings) -> None:
    upgrade_database(test_db_settings)
    downgrade_database(test_db_settings, "base")
    assert current_revision(test_db_settings) is None
    assert _tables(test_db_settings) == {"alembic_version"}
    upgrade_database(test_db_settings)
    assert current_revision(test_db_settings) == "0002_room_photographs"
    assert _tables(test_db_settings) == {"projects", "rooms", "alembic_version"}


def test_failed_migration_rolls_back_ddl(test_db_settings: DatabaseSettings, tmp_path: Path) -> None:
    scripts = tmp_path / "migrations"
    shutil.copytree(MIGRATIONS_DIR, scripts)
    (scripts / "versions" / "0003_broken.py").write_text(
        '"""Deliberately failing revision for rollback verification."""\n'
        "from alembic import op\n"
        "import sqlalchemy as sa\n"
        'revision = "0003_broken"\n'
        'down_revision = "0002_room_photographs"\n'
        "branch_labels = None\n"
        "depends_on = None\n"
        "def upgrade() -> None:\n"
        '    op.create_table("broken_table", sa.Column("id", sa.String(8), primary_key=True))\n'
        '    raise RuntimeError("simulated migration failure")\n'
        "def downgrade() -> None:\n"
        '    op.drop_table("broken_table")\n',
        encoding="utf-8",
    )
    config = alembic_config(test_db_settings, script_location=str(scripts))
    with pytest.raises(RuntimeError, match="simulated migration failure"):
        command.upgrade(config, "head")
    # The failed revision is rolled back atomically; the last good revision stays applied.
    assert current_revision(test_db_settings) == "0002_room_photographs"
    assert "broken_table" not in _tables(test_db_settings)
    assert _tables(test_db_settings) == {"projects", "rooms", "alembic_version"}
    with pytest.raises(RuntimeError, match="simulated migration failure"):
        command.upgrade(config, "head")
    assert "broken_table" not in _tables(test_db_settings)
    upgrade_database(test_db_settings)
    assert current_revision(test_db_settings) == "0002_room_photographs"
    assert _tables(test_db_settings) == {"projects", "rooms", "alembic_version"}


def test_environment_variable_database_path(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    database_path = tmp_path / "env" / "dev.db"
    monkeypatch.setenv("INTERIORLENS_DATABASE_PATH", str(database_path))
    command.upgrade(alembic_config(None), "head")
    settings = DatabaseSettings(environment="development", path=database_path)
    assert current_revision(settings) == "0002_room_photographs"
    assert database_path.is_file()
