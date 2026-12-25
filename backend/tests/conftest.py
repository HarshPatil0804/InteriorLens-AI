"""Shared fixtures: disposable databases and private storage roots only."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.authz.context import OwnerContext  # noqa: E402
from backend.app.db.config import DatabaseSettings  # noqa: E402
from backend.app.db.migrate import upgrade_database  # noqa: E402
from backend.app.db.session import Database  # noqa: E402
from backend.app.storage.service import PrivateStorage  # noqa: E402


def pytest_configure(config: pytest.Config) -> None:
    """Create the ignored parent of the configured basetemp so a fresh clone works."""
    basetemp = getattr(config.option, "basetemp", None)
    if basetemp:
        Path(basetemp).parent.mkdir(parents=True, exist_ok=True)


@pytest.fixture
def test_db_settings(tmp_path_factory: pytest.TempPathFactory) -> DatabaseSettings:
    base = tmp_path_factory.mktemp("db")
    return DatabaseSettings(environment="test", path=(base / "test.db").resolve())


@pytest.fixture
def database(test_db_settings: DatabaseSettings) -> Database:
    upgrade_database(test_db_settings)
    instance = Database(test_db_settings)
    try:
        yield instance
    finally:
        instance.dispose()


@pytest.fixture
def storage_root(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return tmp_path_factory.mktemp("storage").resolve()


@pytest.fixture
def storage(storage_root: Path) -> PrivateStorage:
    return PrivateStorage(storage_root)


@pytest.fixture
def owner_a() -> OwnerContext:
    return OwnerContext("synthetic-owner-a", "test-identity")


@pytest.fixture
def owner_b() -> OwnerContext:
    return OwnerContext("synthetic-owner-b", "test-identity")
