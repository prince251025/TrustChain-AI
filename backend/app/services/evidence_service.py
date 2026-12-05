from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.config import settings
from app.core.security import (
    compute_sha256_bytes,
    safe_join_upload_path,
    sanitize_filename,
    validate_upload_file,
)
from app.models.application import Application
from app.models.evidence import EvidenceItem
from app.services.document_parser import parse_document
from app.services.provenance_service import calculate_evidence_reliability


def ensure_applicant_form_evidence(db: Session, application: Application) -> EvidenceItem:
    """
    Create or retrieve the baseline APPLICANT_FORM evidence item representing
    self-reported claims from the application form (explicitly marked UNVERIFIED_CLAIM).
    """
    existing = (
        db.query(EvidenceItem)
        .filter(
            EvidenceItem.application_id == application.id,
            EvidenceItem.source_type == "APPLICANT_FORM",
        )
        .first()
    )
    if existing:
        return existing

    facts = [
        {
            "key": "monthly_income",
            "value": application.monthly_income,
            "unit": "INR",
            "raw_text": f"Applicant stated monthly income: {application.monthly_income}",
            "fact_type": "UNVERIFIED_CLAIM",
            "confidence": 0.6,
        },
        {
            "key": "credit_score",
            "value": application.credit_score,
            "unit": "POINTS",
            "raw_text": f"Applicant stated credit score: {application.credit_score}",
            "fact_type": "UNVERIFIED_CLAIM",
            "confidence": 0.6,
        },
        {
            "key": "existing_debt",
            "value": application.existing_debt,
            "unit": "INR",
            "raw_text": f"Applicant stated existing debt: {application.existing_debt}",
            "fact_type": "UNVERIFIED_CLAIM",
            "confidence": 0.6,
        },
        {
            "key": "employment_duration_months",
            "value": application.employment_duration_months,
            "unit": "MONTHS",
            "raw_text": f"Applicant stated employment duration: {application.employment_duration_months} months",
            "fact_type": "UNVERIFIED_CLAIM",
            "confidence": 0.6,
        },
        {
            "key": "repayment_status",
            "value": application.previous_repayment_status,
            "unit": None,
            "raw_text": f"Applicant stated repayment status: {application.previous_repayment_status}",
            "fact_type": "UNVERIFIED_CLAIM",
            "confidence": 0.6,
        },
    ]
    reliability, breakdown = calculate_evidence_reliability(
        source_type="APPLICANT_FORM",
        verification_status="VALIDATED",
        extraction_confidence=1.0,
        extracted_facts=facts,
        document_date=application.application_date,
    )
    item = EvidenceItem(
        application_id=application.id,
        category="SUPPORTING",
        source_name="Loan Application Form (Self-Reported)",
        source_type="APPLICANT_FORM",
        verification_status="VALIDATED",
        fact_type="UNVERIFIED_CLAIM",
        reliability_score=reliability,
        extraction_confidence=1.0,
        reliability_breakdown_json=breakdown,
        extracted_facts_json=facts,
        original_value_summary=f"Application {application.application_code} self-reported profile",
        normalized_value_summary=f"income={application.monthly_income}; credit_score={application.credit_score}; debt={application.existing_debt}",
        document_date=application.application_date,
        metadata_json={"origin": "application_form", "note": "Self-reported claims require documentary corroboration"},
        is_demo=application.is_demo,
    )
    db.add(item)
    db.flush()
    return item


def ingest_uploaded_evidence(
    db: Session,
    application: Application,
    category: str,
    source_name: str,
    filename: str,
    mime_type: Optional[str],
    content_bytes: bytes,
) -> EvidenceItem:
    """Validate, hash, safely store, parse, and score an uploaded evidence document."""
    ext = validate_upload_file(filename, content_bytes, settings.max_upload_bytes)
    safe_name = sanitize_filename(filename)
    file_hash = compute_sha256_bytes(content_bytes)
    unique_prefix = str(uuid.uuid4())[:8]
    dest_path = safe_join_upload_path(settings.UPLOAD_DIR, safe_name, unique_prefix)
    dest_path.write_bytes(content_bytes)

    source_type_map = {
        ".pdf": "PDF_DOCUMENT",
        ".csv": "CSV_STATEMENT",
        ".xlsx": "XLSX_LEDGER",
        ".json": "JSON_REPORT",
        ".txt": "TXT_NOTE",
    }
    source_type = source_type_map.get(ext, "TXT_NOTE")

    parsed = parse_document(safe_name, content_bytes)
    # Never mark an uploaded file as externally verified automatically!
    verification_status = "UPLOADED" if parsed["parse_error"] else "PARSED"
    fact_type = "UNVERIFIED_CLAIM" if parsed["parse_error"] else "OBSERVED"

    reliability, breakdown = calculate_evidence_reliability(
        source_type=source_type,
        verification_status=verification_status,
        extraction_confidence=parsed["extraction_confidence"],
        extracted_facts=parsed["facts"],
        document_date=parsed["document_date"],
        parse_error=parsed["parse_error"],
    )

    item = EvidenceItem(
        application_id=application.id,
        category=category,
        source_name=source_name or safe_name,
        source_type=source_type,
        file_name=safe_name,
        file_size=len(content_bytes),
        file_hash_sha256=file_hash,
        mime_type=mime_type,
        verification_status=verification_status,
        fact_type=fact_type,
        reliability_score=reliability,
        extraction_confidence=parsed["extraction_confidence"],
        reliability_breakdown_json=breakdown,
        extracted_facts_json=parsed["facts"],
        original_value_summary=parsed["original_value_summary"],
        normalized_value_summary=parsed["normalized_value_summary"],
        document_date=parsed["document_date"],
        upload_timestamp=datetime.now(timezone.utc),
        metadata_json={**parsed["metadata"], "stored_file": dest_path.name, "parse_error": parsed["parse_error"]},
        is_demo=application.is_demo,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def update_evidence_verification(
    db: Session, evidence: EvidenceItem, verification_status: str, note: Optional[str] = None
) -> EvidenceItem:
    evidence.verification_status = verification_status
    if verification_status == "INDEPENDENTLY_VERIFIED":
        evidence.fact_type = "OBSERVED"
    parse_error = (evidence.metadata_json or {}).get("parse_error")
    reliability, breakdown = calculate_evidence_reliability(
        source_type=evidence.source_type,
        verification_status=verification_status,
        extraction_confidence=evidence.extraction_confidence,
        extracted_facts=evidence.extracted_facts_json or [],
        document_date=evidence.document_date,
        parse_error=parse_error,
    )
    evidence.reliability_score = reliability
    evidence.reliability_breakdown_json = breakdown
    if note:
        meta = dict(evidence.metadata_json or {})
        meta["verification_note"] = note
        evidence.metadata_json = meta
    db.commit()
    db.refresh(evidence)
    return evidence
