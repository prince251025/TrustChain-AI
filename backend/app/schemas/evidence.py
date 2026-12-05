from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


EvidenceCategory = Literal["FINANCIAL", "IDENTITY", "EMPLOYMENT", "CREDIT", "REPAYMENT", "SUPPORTING"]
VerificationStatus = Literal["UPLOADED", "PARSED", "VALIDATED", "INDEPENDENTLY_VERIFIED"]


class ExtractedFact(BaseModel):
    key: str
    value: Any
    unit: Optional[str] = None
    raw_text: Optional[str] = None
    fact_type: Literal["OBSERVED", "INFERRED", "UNVERIFIED_CLAIM"] = "OBSERVED"
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


class EvidenceResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_id: str
    category: str
    source_name: str
    source_type: str
    file_name: Optional[str] = None
    file_size: Optional[int] = None
    file_hash_sha256: Optional[str] = None
    mime_type: Optional[str] = None
    verification_status: str
    fact_type: str
    reliability_score: float
    extraction_confidence: float
    reliability_breakdown_json: Dict[str, Any]
    extracted_facts_json: List[Dict[str, Any]]
    original_value_summary: str
    normalized_value_summary: str
    document_date: Optional[datetime] = None
    upload_timestamp: datetime
    metadata_json: Dict[str, Any]
    is_demo: bool


class EvidenceVerifyRequest(BaseModel):
    verification_status: VerificationStatus
    note: Optional[str] = None


class ConflictResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_id: str
    decision_id: Optional[str] = None
    evidence_ids_json: List[str]
    conflict_category: str
    severity: str
    title: str
    explanation: str
    potential_impact: str
    resolution_status: str
    recommended_action: str
    details_json: Dict[str, Any]
    created_at: datetime


class ConflictUpdateRequest(BaseModel):
    resolution_status: Literal["UNRESOLVED", "UNDER_REVIEW", "RESOLVED", "DISMISSED"]
