from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple


SOURCE_BASE_RELIABILITY: Dict[str, float] = {
    "CREDIT_BUREAU_API": 0.92,
    "JSON_REPORT": 0.85,
    "CSV_STATEMENT": 0.84,
    "XLSX_LEDGER": 0.82,
    "PDF_DOCUMENT": 0.78,
    "TXT_NOTE": 0.62,
    "APPLICANT_FORM": 0.50,
}

VERIFICATION_BONUS: Dict[str, float] = {
    "UPLOADED": -0.10,
    "PARSED": 0.00,
    "VALIDATED": 0.06,
    "INDEPENDENTLY_VERIFIED": 0.12,
}


def calculate_evidence_reliability(
    source_type: str,
    verification_status: str,
    extraction_confidence: float,
    extracted_facts: List[Dict[str, Any]],
    document_date: Optional[datetime] = None,
    parse_error: Optional[str] = None,
) -> Tuple[float, Dict[str, Any]]:
    """
    Transparently compute an evidence item's reliability score in [0.05, 0.99]
    along with an explicit factor breakdown.
    """
    base = SOURCE_BASE_RELIABILITY.get(source_type, 0.65)
    verif_adj = VERIFICATION_BONUS.get(verification_status, 0.0)

    completeness_adj = 0.04 if len(extracted_facts) >= 2 else (0.01 if len(extracted_facts) == 1 else -0.10)
    extraction_adj = round((extraction_confidence - 0.75) * 0.25, 3)

    freshness_adj = 0.0
    age_days: Optional[int] = None
    if document_date is not None:
        dt = document_date if document_date.tzinfo else document_date.replace(tzinfo=timezone.utc)
        age_days = (datetime.now(timezone.utc) - dt).days
        if age_days < 0:
            freshness_adj = -0.15  # Future-dated document anomaly
        elif age_days <= 90:
            freshness_adj = 0.03
        elif age_days <= 180:
            freshness_adj = 0.0
        elif age_days <= 365:
            freshness_adj = -0.10
        else:
            freshness_adj = -0.22

    parse_penalty = -0.35 if parse_error else 0.0

    raw_score = base + verif_adj + completeness_adj + extraction_adj + freshness_adj + parse_penalty
    final_score = round(max(0.05, min(0.99, raw_score)), 3)

    breakdown = {
        "source_type": source_type,
        "base_source_reliability": base,
        "verification_status": verification_status,
        "verification_adjustment": verif_adj,
        "completeness_adjustment": completeness_adj,
        "extraction_quality_adjustment": extraction_adj,
        "freshness_adjustment": freshness_adj,
        "document_age_days": age_days,
        "parse_error_penalty": parse_penalty,
        "final_reliability_score": final_score,
    }
    return final_score, breakdown
