from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FeedbackEvent(Base):
    __tablename__ = "feedback_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    decision_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("decisions.id", ondelete="CASCADE"), index=True
    )
    outcome_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("outcomes.id", ondelete="CASCADE"), index=True
    )
    event_type: Mapped[str] = mapped_column(String(64), default="OUTCOME_SUBMITTED")
    event_payload_json: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    outcome = relationship("Outcome", back_populates="feedback_events")


class ErrorAttribution(Base):
    __tablename__ = "error_attributions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    decision_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("decisions.id", ondelete="CASCADE"), index=True
    )
    outcome_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("outcomes.id", ondelete="CASCADE"), index=True
    )
    expected_result: Mapped[str] = mapped_column(String(64))
    actual_result: Mapped[str] = mapped_column(String(64))
    error_category: Mapped[str] = mapped_column(String(64), index=True)
    attribution_certainty: Mapped[str] = mapped_column(String(32), default="HYPOTHESIS")  # CONFIRMED | HYPOTHESIS | INSUFFICIENT_EVIDENCE
    severity: Mapped[str] = mapped_column(String(32), default="MEDIUM")
    supporting_evidence_json: Mapped[list] = mapped_column(JSON, default=list)
    likely_root_cause: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text)
    recommended_corrective_action: Mapped[str] = mapped_column(Text)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    decision = relationship("Decision", back_populates="error_attributions")
    outcome = relationship("Outcome", back_populates="error_attributions")


class CalibrationVersion(Base):
    __tablename__ = "calibration_versions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    version_tag: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    sample_count: Mapped[int] = mapped_column(Integer, default=0)
    brier_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    expected_calibration_error: Mapped[float | None] = mapped_column(Float, nullable=True)
    accuracy: Mapped[float | None] = mapped_column(Float, nullable=True)
    reliability_bins_json: Mapped[list] = mapped_column(JSON, default=list)
    calibration_params_json: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(32), default="INSUFFICIENT_DATA")  # INSUFFICIENT_DATA | ACTIVE | ARCHIVED
    notes: Mapped[str] = mapped_column(Text, default="")
    activated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value_json: Mapped[dict] = mapped_column(JSON, default=dict)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)
