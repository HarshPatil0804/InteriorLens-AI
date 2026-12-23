"""Typed database configuration validation."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.app.db.config import DatabaseConfigError, DatabaseSettings, load_database_settings


def test_development_default_path(tmp_path: Path) -> None:
    settings = load_database_settings("development", environ={}, project_root=tmp_path)
    assert settings.environment == "development"
    assert settings.path == (tmp_path / "storage" / "dev.db").resolve()
    assert settings.busy_timeout_ms == 5000


def test_development_relative_and_absolute_overrides(tmp_path: Path) -> None:
    relative = load_database_settings(
        "development",
        environ={"INTERIORLENS_DATABASE_PATH": "var/local.db"},
        project_root=tmp_path,
    )
    assert relative.path == (tmp_path / "var" / "local.db").resolve()
    absolute_path = (tmp_path / "custom" / "data.sqlite3").resolve()
    absolute = load_database_settings(
        "development",
        environ={"INTERIORLENS_DATABASE_PATH": str(absolute_path)},
        project_root=tmp_path,
    )
    assert absolute.path == absolute_path.resolve()


def test_test_environment_requires_explicit_distinct_path(tmp_path: Path) -> None:
    with pytest.raises(DatabaseConfigError):
        load_database_settings("test", environ={}, project_root=tmp_path)
    with pytest.raises(DatabaseConfigError):
        load_database_settings(
            "test",
            environ={"INTERIORLENS_TEST_DATABASE_PATH": str(tmp_path / "storage" / "dev.db")},
            project_root=tmp_path,
        )
    settings = load_database_settings(
        "test",
        environ={"INTERIORLENS_TEST_DATABASE_PATH": str(tmp_path / "test" / "scratch.db")},
        project_root=tmp_path,
    )
    assert settings.environment == "test"
    assert settings.path == (tmp_path / "test" / "scratch.db").resolve()


def test_test_database_alias_of_development_file_is_rejected(tmp_path: Path) -> None:
    dev = tmp_path / "storage" / "dev.db"
    dev.parent.mkdir(parents=True)
    dev.write_bytes(b"not a real database")
    alias = tmp_path / "alias.db"
    try:
        os.link(dev, alias)
    except OSError:
        pytest.skip("hard links are not available on this host")
    with pytest.raises(DatabaseConfigError):
        load_database_settings(
            "test",
            environ={
                "INTERIORLENS_DATABASE_PATH": str(dev),
                "INTERIORLENS_TEST_DATABASE_PATH": str(alias),
            },
            project_root=tmp_path,
        )
    distinct = load_database_settings(
        "test",
        environ={
            "INTERIORLENS_DATABASE_PATH": str(dev),
            "INTERIORLENS_TEST_DATABASE_PATH": str(tmp_path / "test" / "scratch.db"),
        },
        project_root=tmp_path,
    )
    assert distinct.path == (tmp_path / "test" / "scratch.db").resolve()


@pytest.mark.parametrize(
    "value",
    [
        "",
        "   ",
        ":memory:",
        "file:dev.db",
        "sqlite:///storage/dev.db",
        "~/.interiorlens/dev.db",
        "storage/dev.txt",
        "storage/dev.db\x00.suffix",
    ],
)
def test_invalid_development_values_fail_closed(tmp_path: Path, value: str) -> None:
    with pytest.raises(DatabaseConfigError):
        load_database_settings("development", environ={"INTERIORLENS_DATABASE_PATH": value}, project_root=tmp_path)


def test_unsupported_environment_rejected(tmp_path: Path) -> None:
    with pytest.raises(DatabaseConfigError):
        load_database_settings("production", environ={}, project_root=tmp_path)


def test_settings_are_frozen_and_strict(tmp_path: Path) -> None:
    settings = DatabaseSettings(environment="test", path=tmp_path / "a.db")
    with pytest.raises(ValidationError):
        settings.path = tmp_path / "b.db"  # type: ignore[misc]
    with pytest.raises(ValidationError):
        DatabaseSettings(environment="test", path=tmp_path / "a.db", extra_field=1)  # type: ignore[call-arg]
    with pytest.raises(ValidationError):
        DatabaseSettings(environment="test", path=Path("relative.db"))
    with pytest.raises(ValidationError):
        DatabaseSettings(environment="test", path=tmp_path / "a.db", busy_timeout_ms=10)
    with pytest.raises(ValidationError):
        DatabaseSettings(environment="test", path=tmp_path / "a.db", busy_timeout_ms=999999)
