from __future__ import annotations

import uuid
from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.base import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class EvidenceItem(Base):
    __tablename__ = "evidence_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    application_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("applications.id", ondelete="CASCADE"), index=True
    )
    category: Mapped[str] = mapped_column(String(64), index=True)
    source_name: Mapped[str] = mapped_column(String(160))
    source_type: Mapped[str] = mapped_column(String(64))
    file_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    file_size: Mapped[int | None] = mapped_column(Integer, nullable=True)
    file_hash_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    mime_type: Mapped[str | None] = mapped_column(String(120), nullable=True)
    verification_status: Mapped[str] = mapped_column(String(64), default="UPLOADED")
    fact_type: Mapped[str] = mapped_column(String(64), default="OBSERVED")
    reliability_score: Mapped[float] = mapped_column(Float, default=0.5)
    extraction_confidence: Mapped[float] = mapped_column(Float, default=0.5)
    reliability_breakdown_json: Mapped[dict] = mapped_column(JSON, default=dict)
    extracted_facts_json: Mapped[list] = mapped_column(JSON, default=list)
    original_value_summary: Mapped[str] = mapped_column(Text, default="")
    normalized_value_summary: Mapped[str] = mapped_column(Text, default="")
    document_date: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    upload_timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    metadata_json: Mapped[dict] = mapped_column(JSON, default=dict)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    application = relationship("Application", back_populates="evidence_items")
