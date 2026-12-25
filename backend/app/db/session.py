"""Explicit session and transaction lifecycle."""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

from .config import DatabaseSettings
from .engine import create_database_engine


class Database:
    """Owns one engine and session factory for a validated database file."""

    def __init__(self, settings: DatabaseSettings) -> None:
        self.settings = settings
        self.engine: Engine = create_database_engine(settings)
        self.session_factory: sessionmaker[Session] = sessionmaker(
            bind=self.engine,
            autoflush=False,
            expire_on_commit=False,
        )

    @contextmanager
    def session(self) -> Iterator[Session]:
        """Yield a session and always close it. Callers manage transactions."""
        session = self.session_factory()
        try:
            yield session
        finally:
            session.close()

    @contextmanager
    def transaction(self) -> Iterator[Session]:
        """Yield a session inside one transaction. Commit on success, roll back on failure."""
        with self.session() as session:
            with session.begin():
                yield session

    def dispose(self) -> None:
        """Close pooled connections. Safe to call once at shutdown."""
        self.engine.dispose()
