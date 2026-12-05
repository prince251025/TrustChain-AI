from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.core.logging import logger


def _create_engine():
    url = settings.DATABASE_URL
    connect_args = {}
    if url.startswith("sqlite"):
        connect_args = {"check_same_thread": False}

    try:
        engine = create_engine(url, connect_args=connect_args, pool_pre_ping=True)
        if url.startswith("postgresql"):
            with engine.connect() as conn:
                conn.exec_driver_sql("SELECT 1")
        return engine
    except Exception as exc:
        if not url.startswith("sqlite"):
            fallback_url = "sqlite:///./trustchain.db"
            logger.warning(
                "Primary database unavailable (%s). Falling back to SQLite at %s",
                exc.__class__.__name__,
                fallback_url,
            )
            return create_engine(fallback_url, connect_args={"check_same_thread": False}, pool_pre_ping=True)
        raise


engine = _create_engine()

if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
