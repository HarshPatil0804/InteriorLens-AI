"""SQLite engine setup with foreign keys, WAL and explicit transaction control."""

from __future__ import annotations

from sqlalchemy import Engine, create_engine, event

from .config import DatabaseSettings


def sqlite_url(settings: DatabaseSettings) -> str:
    return f"sqlite:///{settings.path.as_posix()}"


def create_database_engine(settings: DatabaseSettings) -> Engine:
    """Create a SQLite engine bound to one validated file.

    Python's sqlite3 driver defaults to implicit transactions that do not wrap
    DDL. We disable driver-side transaction handling and emit BEGIN explicitly
    so migrations and service transactions are atomic, including DDL rollback.
    """
    if settings.environment == "development":
        settings.path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_engine(
        sqlite_url(settings),
        connect_args={"timeout": settings.busy_timeout_ms / 1000.0, "check_same_thread": False},
        pool_pre_ping=False,
    )

    @event.listens_for(engine, "connect")
    def _configure_connection(dbapi_connection, _connection_record) -> None:
        dbapi_connection.isolation_level = None
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute(f"PRAGMA busy_timeout={int(settings.busy_timeout_ms)}")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
        finally:
            cursor.close()

    @event.listens_for(engine, "begin")
    def _emit_begin(connection) -> None:
        connection.exec_driver_sql("BEGIN")

    return engine
