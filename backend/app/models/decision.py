from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Decision(Base):
    __tablename__ = "decisions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    result: Mapped[str] = mapped_column(String(32), index=True)  # APPROVE | REJECT | NEEDS_REVIEW
    confidence_score: Mapped[float] = mapped_column(Float)
    confidence_level: Mapped[str] = mapped_column(String(32))  # HIGH | MEDIUM | LOW
    calibration_status: Mapped[str] = mapped_column(String(64), default="INSUFFICIENT_DATA")
    calibrated_confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    confidence_breakdown_json: Mapped[dict] = mapped_column(JSON, default=dict)
    reasoning_factors_json: Mapped[list] = mapped_column(JSON, default=list)
    missing_information_json: Mapped[list] = mapped_column(JSON, default=list)
    policy_evaluations_json: Mapped[list] = mapped_column(JSON, default=list)
    risk_indicators_json: Mapped[list] = mapped_column(JSON, default=list)
    recommended_actions_json: Mapped[list] = mapped_column(JSON, default=list)
    uncertainty_json: Mapped[list] = mapped_column(JSON, default=list)
    explanation: Mapped[str] = mapped_column(Text)
    llm_enhanced: Mapped[bool] = mapped_column(Boolean, default=False)
    model_version: Mapped[str] = mapped_column(String(64), default="trustchain-engine-v1.0.0")
    policy_version_snapshot: Mapped[str] = mapped_column(String(64), default="v1")
    calibration_version_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)

    application = relationship("Application", back_populates="decisions")
    audit_records = relationship("AuditRecord", back_populates="decision", cascade="all, delete-orphan")
    outcomes = relationship("Outcome", back_populates="decision", cascade="all, delete-orphan")
    error_attributions = relationship("ErrorAttribution", back_populates="decision", cascade="all, delete-orphan")
