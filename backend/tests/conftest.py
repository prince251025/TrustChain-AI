from __future__ import annotations

import asyncio
import os
import sys
from pathlib import Path

import httpx
import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TEST_DB_PATH = BACKEND_DIR / "test_trustchain.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["DEMO_MODE"] = "true"
os.environ["LLM_PROVIDER"] = "none"

from app.database.base import Base  # noqa: E402
from app.database.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.services.policy_engine import ensure_default_policies  # noqa: E402


class SyncASGIClient:
    """Synchronous wrapper over httpx.AsyncClient + ASGITransport (avoids thread socketpair deadlocks)."""

    def __init__(self, asgi_app):
        self._app = asgi_app
        self._loop = asyncio.new_event_loop()

    def request(self, method: str, url: str, **kwargs) -> httpx.Response:
        async def _call():
            transport = httpx.ASGITransport(app=self._app)
            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
                return await ac.request(method, url, **kwargs)

        return self._loop.run_until_complete(_call())

    def get(self, url: str, **kwargs) -> httpx.Response:
        return self.request("GET", url, **kwargs)

    def post(self, url: str, **kwargs) -> httpx.Response:
        return self.request("POST", url, **kwargs)

    def put(self, url: str, **kwargs) -> httpx.Response:
        return self.request("PUT", url, **kwargs)

    def patch(self, url: str, **kwargs) -> httpx.Response:
        return self.request("PATCH", url, **kwargs)

    def delete(self, url: str, **kwargs) -> httpx.Response:
        return self.request("DELETE", url, **kwargs)

    def close(self) -> None:
        self._loop.close()


@pytest.fixture(scope="session", autouse=True)
def setup_test_db():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_policies(db)
    finally:
        db.close()
    yield
    engine.dispose()
    for p in [TEST_DB_PATH, BACKEND_DIR / "t.db", BACKEND_DIR / "t2.db"]:
        if p.exists():
            try:
                p.unlink()
            except OSError:
                pass


@pytest.fixture()
def client():
    c = SyncASGIClient(app)
    try:
        yield c
    finally:
        c.close()
