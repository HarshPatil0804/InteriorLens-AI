"""Programmatic access to Alembic migrations for disposable and real databases."""

from __future__ import annotations

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext

from .config import PROJECT_ROOT, DatabaseSettings
from .engine import create_database_engine

MIGRATIONS_DIR = PROJECT_ROOT / "backend" / "migrations"


def alembic_config(settings: DatabaseSettings | None = None, script_location: str | None = None) -> Config:
    """Build an Alembic config. The database comes from explicit settings or environment."""
    config = Config()
    config.set_main_option("script_location", script_location or str(MIGRATIONS_DIR))
    config.set_main_option("prepend_sys_path", str(PROJECT_ROOT))
    config.set_main_option("path_separator", "os")
    config.attributes["database_settings"] = settings
    config.attributes["configure_logger"] = False
    return config


def upgrade_database(settings: DatabaseSettings, revision: str = "head") -> None:
    command.upgrade(alembic_config(settings), revision)


def downgrade_database(settings: DatabaseSettings, revision: str) -> None:
    command.downgrade(alembic_config(settings), revision)


def current_revision(settings: DatabaseSettings) -> str | None:
    """Return the applied Alembic revision, or None when no revision table exists."""
    engine = create_database_engine(settings)
    try:
        with engine.connect() as connection:
            return MigrationContext.configure(connection).get_current_revision()
    finally:
        engine.dispose()
