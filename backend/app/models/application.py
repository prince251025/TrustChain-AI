from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Application(Base):
    __tablename__ = "applications"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    application_code: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    applicant_name: Mapped[str] = mapped_column(String(160))
    requested_amount: Mapped[float] = mapped_column(Float)
    monthly_income: Mapped[float] = mapped_column(Float)
    employment_type: Mapped[str] = mapped_column(String(64))
    employment_duration_months: Mapped[int] = mapped_column(Integer)
    credit_score: Mapped[int] = mapped_column(Integer)
    existing_debt: Mapped[float] = mapped_column(Float, default=0.0)
    previous_repayment_status: Mapped[str] = mapped_column(String(64), default="NONE")
    application_date: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    status: Mapped[str] = mapped_column(String(32), default="DRAFT", index=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    demo_scenario: Mapped[str | None] = mapped_column(String(120), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    evidence_items = relationship("EvidenceItem", back_populates="application", cascade="all, delete-orphan")
    conflicts = relationship("Conflict", back_populates="application", cascade="all, delete-orphan")
    decisions = relationship("Decision", back_populates="application", cascade="all, delete-orphan")
