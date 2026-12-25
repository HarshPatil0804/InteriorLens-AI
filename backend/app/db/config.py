"""Typed SQLite configuration. Invalid configuration fails closed."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Literal, Mapping

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

PROJECT_ROOT = Path(__file__).resolve().parents[3]
DATABASE_ENVIRONMENTS = ("development", "test")
ALLOWED_SUFFIXES = {".db", ".sqlite", ".sqlite3"}


class DatabaseConfigError(ValueError):
    """Raised when database configuration is missing, invalid or unsafe."""


class DatabaseSettings(BaseModel):
    """Validated settings for one SQLite database file."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    environment: Literal["development", "test"]
    path: Path
    busy_timeout_ms: int = Field(default=5000, ge=100, le=60000)

    @field_validator("path")
    @classmethod
    def _validate_path(cls, value: Path) -> Path:
        if "\x00" in str(value):
            raise ValueError("database path contains a NUL character")
        if not value.is_absolute():
            raise ValueError("database path must be absolute")
        resolved = value.resolve(strict=False)
        if resolved == Path(resolved.anchor):
            raise ValueError("database path must point to a file")
        if resolved.name.lower() in {"", ".", ".."}:
            raise ValueError("database path must point to a file")
        if resolved.suffix.lower() not in ALLOWED_SUFFIXES:
            raise ValueError("database path must end with .db, .sqlite or .sqlite3")
        return resolved


def _resolve_configured_path(value: str | None, default: Path, project_root: Path, name: str) -> Path:
    if value is None:
        return default
    candidate = value.strip()
    if not candidate or candidate.startswith("~"):
        raise DatabaseConfigError(f"{name} is empty or unsupported.")
    lowered = candidate.lower()
    if "\x00" in candidate or "://" in candidate or lowered.startswith("file:") or lowered == ":memory:":
        raise DatabaseConfigError(f"{name} must be a filesystem path, not a database URL.")
    path = Path(candidate)
    if not path.is_absolute():
        path = project_root / path
    return path


def _same_physical_file(first: Path, second: Path) -> bool:
    """Return True when two configured paths can name the same physical file."""
    if os.path.normcase(str(first)) == os.path.normcase(str(second)):
        return True
    try:
        if first.exists() and second.exists():
            return os.path.samefile(first, second)
    except OSError:
        return True
    return False


def load_database_settings(
    environment: str = "development",
    environ: Mapping[str, str] | None = None,
    project_root: Path | None = None,
) -> DatabaseSettings:
    """Load settings from the environment. Test databases must differ from development."""
    if environment not in DATABASE_ENVIRONMENTS:
        raise DatabaseConfigError("Unsupported database environment.")
    env = os.environ if environ is None else environ
    root = (PROJECT_ROOT if project_root is None else Path(project_root)).resolve()
    dev_default = root / "storage" / "dev.db"
    dev_path = _resolve_configured_path(env.get("INTERIORLENS_DATABASE_PATH"), dev_default, root, "INTERIORLENS_DATABASE_PATH")
    if environment == "development":
        try:
            return DatabaseSettings(environment="development", path=dev_path)
        except ValidationError as exc:
            raise DatabaseConfigError("Invalid development database configuration.") from exc
    test_value = env.get("INTERIORLENS_TEST_DATABASE_PATH")
    if test_value is None:
        raise DatabaseConfigError("INTERIORLENS_TEST_DATABASE_PATH is required for the test environment.")
    test_path = _resolve_configured_path(test_value, dev_default, root, "INTERIORLENS_TEST_DATABASE_PATH")
    try:
        settings = DatabaseSettings(environment="test", path=test_path)
        dev_settings = DatabaseSettings(environment="development", path=dev_path)
    except ValidationError as exc:
        raise DatabaseConfigError("Invalid test database configuration.") from exc
    if _same_physical_file(settings.path, dev_settings.path):
        raise DatabaseConfigError("Test database must differ from the development database.")
    return settings
