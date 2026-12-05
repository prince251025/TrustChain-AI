from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Outcome(Base):
    __tablename__ = "outcomes"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    decision_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("decisions.id", ondelete="CASCADE"), index=True
    )
    actual_outcome: Mapped[str] = mapped_column(String(32), index=True)  # SUCCESS | FAILURE | PARTIAL_SUCCESS | PENDING | UNKNOWN
    outcome_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    observation_period_days: Mapped[int] = mapped_column(Integer, default=180)
    repayment_status: Mapped[str] = mapped_column(String(64), default="PAID_ON_TIME")
    financial_loss: Mapped[float] = mapped_column(Float, default=0.0)
    feedback_notes: Mapped[str] = mapped_column(Text, default="")
    supporting_evidence_ref: Mapped[str | None] = mapped_column(Text, nullable=True)
    prediction_correct: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    eligible_for_learning: Mapped[bool] = mapped_column(Boolean, default=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    decision = relationship("Decision", back_populates="outcomes")
    feedback_events = relationship("FeedbackEvent", back_populates="outcome", cascade="all, delete-orphan")
    error_attributions = relationship("ErrorAttribution", back_populates="outcome", cascade="all, delete-orphan")
