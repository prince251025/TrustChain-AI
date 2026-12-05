from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.audit import AuditRecord
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem


HASH_CHAIN_LIMITATIONS = (
    "Hash chaining detects post-hoc modifications to stored audit JSON payloads or sequence order "
    "within this database. However, a local hash chain alone cannot prevent tampering if an attacker "
    "with full database write access recomputes the entire chain. Production deployments should anchor "
    "periodic root hashes to external append-only/WORM storage."
)


def canonical_json(data: Dict[str, Any]) -> str:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), default=str)


def compute_audit_hash(payload: Dict[str, Any], previous_hash: str) -> str:
    material = f"{previous_hash}|{canonical_json(payload)}"
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def build_audit_payload(
    audit_id: str,
    application: Application,
    decision: Decision,
    evidence_items: List[EvidenceItem],
    conflicts: List[Conflict],
    outcome_dict: Optional[Dict[str, Any]] = None,
    error_attribution_dict: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    return {
        "audit_id": audit_id,
        "decision_id": decision.id,
        "application_id": application.id,
        "application_code": application.application_code,
        "created_at": (
            decision.created_at.isoformat()
            if decision.created_at
            else datetime.now(timezone.utc).isoformat()
        ),
        "input_summary": {
            "applicant_name": application.applicant_name,
            "requested_amount": application.requested_amount,
            "monthly_income_stated": application.monthly_income,
            "employment_type": application.employment_type,
            "employment_duration_months": application.employment_duration_months,
            "credit_score_stated": application.credit_score,
            "existing_debt_stated": application.existing_debt,
            "previous_repayment_status": application.previous_repayment_status,
            "application_date": application.application_date.isoformat() if application.application_date else None,
            "is_demo": application.is_demo,
        },
        "evidence_used": [
            {
                "evidence_id": e.id,
                "category": e.category,
                "source_name": e.source_name,
                "source_type": e.source_type,
                "verification_status": e.verification_status,
                "fact_type": e.fact_type,
                "reliability_score": e.reliability_score,
                "extraction_confidence": e.extraction_confidence,
                "file_hash_sha256": e.file_hash_sha256,
                "extracted_facts": e.extracted_facts_json,
            }
            for e in evidence_items
        ],
        "source_provenance": [
            {
                "evidence_id": e.id,
                "source_name": e.source_name,
                "source_type": e.source_type,
                "file_name": e.file_name,
                "file_hash_sha256": e.file_hash_sha256,
                "upload_timestamp": e.upload_timestamp.isoformat() if e.upload_timestamp else None,
                "reliability_breakdown": e.reliability_breakdown_json,
            }
            for e in evidence_items
        ],
        "supporting_evidence": [
            {
                "evidence_id": e.id,
                "source_name": e.source_name,
                "category": e.category,
                "reliability_score": e.reliability_score,
                "summary": e.normalized_value_summary,
            }
            for e in evidence_items
            if e.source_type != "APPLICANT_FORM" and e.reliability_score >= 0.6
        ],
        "conflicting_evidence": [
            {
                "conflict_id": c.id,
                "category": c.conflict_category,
                "severity": c.severity,
                "title": c.title,
                "explanation": c.explanation,
                "evidence_ids": c.evidence_ids_json,
                "resolution_status": c.resolution_status,
            }
            for c in conflicts
        ],
        "missing_information": decision.missing_information_json or [],
        "reasoning_factors": decision.reasoning_factors_json or [],
        "confidence": {
            "score": decision.confidence_score,
            "level": decision.confidence_level,
            "calibration_status": decision.calibration_status,
            "calibrated_confidence": decision.calibrated_confidence,
            "factor_breakdown": decision.confidence_breakdown_json or {},
        },
        "policy_evaluations": decision.policy_evaluations_json or [],
        "decision": {
            "result": decision.result,
            "explanation": decision.explanation,
            "llm_enhanced": decision.llm_enhanced,
        },
        "uncertainty": decision.uncertainty_json or [],
        "recommended_actions": decision.recommended_actions_json or [],
        "model_version": decision.model_version,
        "policy_version": decision.policy_version_snapshot,
        "outcome": outcome_dict,
        "error_attribution": error_attribution_dict,
    }


def create_audit_record(
    db: Session,
    application: Application,
    decision: Decision,
    evidence_items: List[EvidenceItem],
    conflicts: List[Conflict],
    event_type: str = "DECISION_CREATED",
    outcome_dict: Optional[Dict[str, Any]] = None,
    error_attribution_dict: Optional[Dict[str, Any]] = None,
) -> AuditRecord:
    last_record = db.query(AuditRecord).order_by(AuditRecord.sequence_number.desc()).first()
    seq = (last_record.sequence_number + 1) if last_record else 1
    prev_hash = last_record.record_hash if last_record else "GENESIS"

    audit_id = str(uuid.uuid4())
    payload = build_audit_payload(
        audit_id=audit_id,
        application=application,
        decision=decision,
        evidence_items=evidence_items,
        conflicts=conflicts,
        outcome_dict=outcome_dict,
        error_attribution_dict=error_attribution_dict,
    )
    record_hash = compute_audit_hash(payload, prev_hash)

    record = AuditRecord(
        id=audit_id,
        decision_id=decision.id,
        application_id=application.id,
        sequence_number=seq,
        event_type=event_type,
        previous_hash=prev_hash,
        record_hash=record_hash,
        payload_json=payload,
        created_at=datetime.now(timezone.utc),
    )
    db.add(record)
    db.flush()
    return record


def verify_audit_integrity(db: Session, audit_id: str) -> Optional[Dict[str, Any]]:
    record = db.query(AuditRecord).filter(AuditRecord.id == audit_id).first()
    if not record:
        return None

    recomputed = compute_audit_hash(record.payload_json or {}, record.previous_hash)
    record_hash_valid = recomputed == record.record_hash

    if record.sequence_number == 1:
        expected_prev = "GENESIS"
    else:
        prev_record = (
            db.query(AuditRecord)
            .filter(AuditRecord.sequence_number == record.sequence_number - 1)
            .first()
        )
        expected_prev = prev_record.record_hash if prev_record else "MISSING_PREDECESSOR"

    chain_link_valid = record.previous_hash == expected_prev
    overall_valid = record_hash_valid and chain_link_valid

    if overall_valid:
        details = f"Audit record #{record.sequence_number} SHA-256 digest and predecessor link verified intact."
    elif not record_hash_valid:
        details = "TAMPER ALERT: Recomputed SHA-256 digest does not match stored record_hash."
    else:
        details = "CHAIN BREAK ALERT: previous_hash does not match predecessor audit record."

    return {
        "audit_id": record.id,
        "decision_id": record.decision_id,
        "record_hash_valid": record_hash_valid,
        "chain_link_valid": chain_link_valid,
        "overall_valid": overall_valid,
        "sequence_number": record.sequence_number,
        "stored_hash": record.record_hash,
        "recomputed_hash": recomputed,
        "previous_hash": record.previous_hash,
        "expected_previous_hash": expected_prev,
        "verification_timestamp": datetime.now(timezone.utc),
        "limitations_note": HASH_CHAIN_LIMITATIONS,
        "details": details,
    }
