from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List

from pydantic import BaseModel, ConfigDict


class AuditRecordResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    decision_id: str
    application_id: str
    sequence_number: int
    event_type: str
    previous_hash: str
    record_hash: str
    payload_json: Dict[str, Any]
    created_at: datetime


class AuditVerificationResponse(BaseModel):
    audit_id: str
    decision_id: str
    record_hash_valid: bool
    chain_link_valid: bool
    overall_valid: bool
    sequence_number: int
    stored_hash: str
    recomputed_hash: str
    previous_hash: str
    expected_previous_hash: str
    verification_timestamp: datetime
    limitations_note: str
    details: str
