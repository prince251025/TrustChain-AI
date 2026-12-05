from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.config import settings
from app.models.conflict import Conflict
from app.models.evidence import EvidenceItem
from app.models.outcome import Outcome
from app.models.feedback import SystemSetting
from app.services.calibration_service import apply_calibration_to_score, get_active_calibration


def get_confidence_thresholds(db: Session) -> Tuple[float, float]:
    setting = db.query(SystemSetting).filter(SystemSetting.key == "confidence_thresholds").first()
    if setting and isinstance(setting.value_json, dict):
        high = float(setting.value_json.get("high", settings.CONFIDENCE_HIGH_THRESHOLD))
        medium = float(setting.value_json.get("medium", settings.CONFIDENCE_MEDIUM_THRESHOLD))
        return high, medium
    return settings.CONFIDENCE_HIGH_THRESHOLD, settings.CONFIDENCE_MEDIUM_THRESHOLD


def calculate_confidence(
    db: Session,
    evidence_items: List[EvidenceItem],
    conflicts: List[Conflict],
    missing_info: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """
    Compute explainable confidence score (0-100) using transparent weighted factors
    and explicit deductions for conflicts and missing information.
    """
    doc_evidence = [e for e in evidence_items if e.source_type != "APPLICANT_FORM"]

    # 1. Extraction quality (25 pts max)
    if doc_evidence:
        avg_extraction = sum(e.extraction_confidence for e in doc_evidence) / len(doc_evidence)
    else:
        avg_extraction = 0.25
    extraction_pts = round(avg_extraction * 25.0, 2)

    # 2. Source reliability & verification depth (25 pts max)
    if doc_evidence:
        avg_rel = sum(e.reliability_score for e in doc_evidence) / len(doc_evidence)
    else:
        avg_rel = 0.20
    reliability_pts = round(avg_rel * 25.0, 2)

    # 3. Evidence completeness across 4 core categories (20 pts max)
    core_cats = {"FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"}
    covered = len(core_cats.intersection({e.category for e in doc_evidence}))
    completeness_ratio = covered / len(core_cats)
    completeness_pts = round(completeness_ratio * 20.0, 2)

    # 4. Agreement between sources (15 pts max)
    unresolved = [c for c in conflicts if c.resolution_status in {"UNRESOLVED", "UNDER_REVIEW"}]
    agreement_ratio = max(0.0, 1.0 - (len(unresolved) * 0.28))
    agreement_pts = round(agreement_ratio * 15.0, 2)

    # 5. Historical prediction performance baseline (15 pts max)
    matured_outcomes = (
        db.query(Outcome)
        .filter(Outcome.eligible_for_learning.is_(True), Outcome.prediction_correct.isnot(None))
        .all()
    )
    if len(matured_outcomes) >= 3:
        hist_acc = sum(1 for o in matured_outcomes if o.prediction_correct) / len(matured_outcomes)
        historical_pts = round(hist_acc * 15.0, 2)
        hist_note = f"Based on {len(matured_outcomes)} matured outcomes ({hist_acc*100:.1f}% accuracy)"
    else:
        historical_pts = 10.5  # Neutral conservative prior when history is sparse
        hist_note = "Conservative neutral prior (insufficient matured historical outcomes)"

    gross_score = extraction_pts + reliability_pts + completeness_pts + agreement_pts + historical_pts

    # Explicit penalties for conflicts and missing information
    sev_penalty_map = {"LOW": 4.0, "MEDIUM": 10.0, "HIGH": 18.0, "CRITICAL": 28.0}
    conflict_penalty = sum(sev_penalty_map.get(c.severity, 8.0) for c in unresolved)
    conflict_penalty = min(45.0, conflict_penalty)

    missing_penalty = 0.0
    for m in missing_info:
        missing_penalty += 8.0 if m.get("severity") in {"HIGH", "CRITICAL"} else 4.0
    missing_penalty = min(28.0, missing_penalty)

    raw_confidence = round(max(8.0, min(97.0, gross_score - conflict_penalty - missing_penalty)), 2)

    active_cal = get_active_calibration(db)
    calibrated_score, cal_status = apply_calibration_to_score(raw_confidence, active_cal)
    effective_score = calibrated_score if calibrated_score is not None else raw_confidence

    high_thr, med_thr = get_confidence_thresholds(db)
    if effective_score >= high_thr:
        level = "HIGH"
    elif effective_score >= med_thr:
        level = "MEDIUM"
    else:
        level = "LOW"

    breakdown = {
        "positive_contributions": [
            {
                "factor": "Evidence Extraction Quality",
                "weight_max": 25.0,
                "score": extraction_pts,
                "detail": f"Average extraction confidence {avg_extraction*100:.1f}% across {len(doc_evidence)} documentary source(s).",
            },
            {
                "factor": "Source Reliability & Verification",
                "weight_max": 25.0,
                "score": reliability_pts,
                "detail": f"Average source reliability {avg_rel*100:.1f}% (distinguishing parsed vs verified sources).",
            },
            {
                "factor": "Evidence Completeness",
                "weight_max": 20.0,
                "score": completeness_pts,
                "detail": f"{covered}/{len(core_cats)} core evidence categories present (Financial, Credit, Identity, Employment).",
            },
            {
                "factor": "Cross-Source Agreement",
                "weight_max": 15.0,
                "score": agreement_pts,
                "detail": f"{len(unresolved)} unresolved conflict(s) affecting inter-source consistency.",
            },
            {
                "factor": "Historical Calibration Prior",
                "weight_max": 15.0,
                "score": historical_pts,
                "detail": hist_note,
            },
        ],
        "deductions": [
            {
                "factor": "Unresolved Evidence Conflicts",
                "penalty": -round(conflict_penalty, 2),
                "detail": f"{len(unresolved)} conflict(s) detected across evidence sources.",
            },
            {
                "factor": "Missing Required Information",
                "penalty": -round(missing_penalty, 2),
                "detail": f"{len(missing_info)} missing evidence item(s) identified.",
            },
        ],
        "gross_score": round(gross_score, 2),
        "raw_uncalibrated_score": raw_confidence,
        "calibrated_score": calibrated_score,
        "final_score": effective_score,
        "thresholds": {"high": high_thr, "medium": med_thr},
        "calibration_note": (
            f"Calibrated via {active_cal.version_tag} (n={active_cal.sample_count})"
            if cal_status == "CALIBRATION_ACTIVE" and active_cal
            else "Calibration data insufficient. Displaying transparent weighted evidence confidence."
        ),
        "calibration_version_id": active_cal.id if cal_status == "CALIBRATION_ACTIVE" and active_cal else None,
        "disclaimer": "Confidence measures evidence completeness, agreement, and reliability — not probability of repayment.",
    }

    return {
        "score": effective_score,
        "raw_score": raw_confidence,
        "calibrated_score": calibrated_score,
        "level": level,
        "calibration_status": cal_status,
        "calibration_version_id": active_cal.id if cal_status == "CALIBRATION_ACTIVE" and active_cal else None,
        "breakdown": breakdown,
    }
