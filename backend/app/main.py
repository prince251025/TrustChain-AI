from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import analytics, applications, audit, decisions, evidence, feedback, graph, policies
from app.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.logging import logger
from app.database.base import Base
from app.database.session import SessionLocal, engine
from app.services.policy_engine import ensure_default_policies


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        ensure_default_policies(db)
    finally:
        db.close()
    logger.info("TrustChain AI backend initialized (dialect=%s, demo_mode=%s)", engine.dialect.name, settings.DEMO_MODE)
    yield


app = FastAPI(
    title="TrustChain AI — Self-Auditing AI Decision Engine",
    description="Evidence-backed, conflict-aware, calibrated AI decision intelligence with tamper-evident audit trails.",
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

register_exception_handlers(app)

app.include_router(applications.router, prefix="/api")
app.include_router(evidence.router, prefix="/api")
app.include_router(decisions.router, prefix="/api")
app.include_router(graph.router, prefix="/api")
app.include_router(audit.router, prefix="/api")
app.include_router(feedback.router, prefix="/api")
app.include_router(analytics.router, prefix="/api")
app.include_router(policies.router, prefix="/api")


@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "demo_mode": settings.DEMO_MODE,
        "llm_enabled": settings.llm_enabled,
    }
