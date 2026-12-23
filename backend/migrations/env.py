"""Alembic environment. Uses the application's validated SQLite engine settings."""

from __future__ import annotations

import os
import sys
from logging.config import fileConfig
from pathlib import Path

from alembic import context

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.db import models  # noqa: E402,F401  (registers ORM tables)
from backend.app.db.base import Base  # noqa: E402
from backend.app.db.config import DatabaseSettings, load_database_settings  # noqa: E402
from backend.app.db.engine import create_database_engine, sqlite_url  # noqa: E402

config = context.config
if config.config_file_name is not None and config.attributes.get("configure_logger", True):
    fileConfig(config.config_file_name, disable_existing_loggers=False)

target_metadata = Base.metadata


def _settings() -> DatabaseSettings:
    settings = config.attributes.get("database_settings")
    if settings is not None:
        return settings
    return load_database_settings("development", environ=dict(os.environ))


def run_migrations_offline() -> None:
    settings = _settings()
    context.configure(
        url=sqlite_url(settings),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    settings = _settings()
    if settings.environment == "development":
        settings.path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_database_engine(settings)
    try:
        with engine.connect() as connection:
            context.configure(connection=connection, target_metadata=target_metadata, render_as_batch=True)
            with context.begin_transaction():
                context.run_migrations()
    finally:
        engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
