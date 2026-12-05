from __future__ import annotations

from collections import Counter
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.audit import AuditRecord
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.feedback import CalibrationVersion, ErrorAttribution
from app.models.outcome import Outcome
from app.services.calibration_service import get_active_calibration


def get_overview_analytics(db: Session) -> Dict[str, Any]:
    decisions = db.query(Decision).order_by(Decision.created_at.desc()).all()
    conflicts = db.query(Conflict).all()
    outcomes = db.query(Outcome).all()
    audits = db.query(AuditRecord).order_by(AuditRecord.sequence_number.desc()).limit(8).all()
    evidence_all = db.query(EvidenceItem).all()

    total_decisions = len(decisions)
    approved = sum(1 for d in decisions if d.result == "APPROVE")
    rejected = sum(1 for d in decisions if d.result == "REJECT")
    needs_review = sum(1 for d in decisions if d.result == "NEEDS_REVIEW")

    avg_confidence = round(sum(d.confidence_score for d in decisions) / total_decisions, 2) if total_decisions else 0.0
    missing_alerts = sum(len(d.missing_information_json or []) for d in decisions)

    # Matured labeled outcomes
    matured = [o for o in outcomes if o.eligible_for_learning and o.prediction_correct is not None]
    prediction_accuracy = (
        round((sum(1 for o in matured if o.prediction_correct) / len(matured)) * 100.0, 2)
        if matured
        else None
    )
    decisions_with_outcomes = {o.decision_id for o in outcomes if o.actual_outcome not in {"PENDING", "UNKNOWN"}}
    pending_feedback = sum(1 for d in decisions if d.id not in decisions_with_outcomes)

    # Confidence distribution buckets
    conf_buckets = [
        {"range": "0-40%", "count": sum(1 for d in decisions if d.confidence_score < 40)},
        {"range": "40-60%", "count": sum(1 for d in decisions if 40 <= d.confidence_score < 60)},
        {"range": "60-80%", "count": sum(1 for d in decisions if 60 <= d.confidence_score < 80)},
        {"range": "80-100%", "count": sum(1 for d in decisions if d.confidence_score >= 80)},
    ]

    # Decision trends grouped by date
    trend_map: Dict[str, Dict[str, Any]] = {}
    for d in reversed(decisions):
        day = d.created_at.date().isoformat() if d.created_at else "unknown"
        entry = trend_map.setdefault(day, {"date": day, "APPROVE": 0, "REJECT": 0, "NEEDS_REVIEW": 0, "total": 0})
        entry[d.result] = entry.get(d.result, 0) + 1
        entry["total"] += 1

    # Outcome trends
    out_counts = Counter(o.actual_outcome for o in outcomes)
    outcome_breakdown = [{"outcome": k, "count": v} for k, v in out_counts.items()]

    # Recent decisions enriched with application name/code
    app_lookup = {a.id: a for a in db.query(Application).all()}
    recent_decisions = [
        {
            "id": d.id,
            "application_id": d.application_id,
            "application_code": app_lookup[d.application_id].application_code if d.application_id in app_lookup else "",
            "applicant_name": app_lookup[d.application_id].applicant_name if d.application_id in app_lookup else "",
            "requested_amount": app_lookup[d.application_id].requested_amount if d.application_id in app_lookup else 0,
            "result": d.result,
            "confidence_score": d.confidence_score,
            "confidence_level": d.confidence_level,
            "is_demo": d.is_demo,
            "created_at": d.created_at.isoformat() if d.created_at else None,
        }
        for d in decisions[:6]
    ]

    recent_audit_events = [
        {
            "audit_id": a.id,
            "decision_id": a.decision_id,
            "sequence_number": a.sequence_number,
            "event_type": a.event_type,
            "record_hash": a.record_hash,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in audits
    ]

    active_cal = get_active_calibration(db)

    return {
        "kpis": {
            "total_decisions": total_decisions,
            "approved_decisions": approved,
            "rejected_decisions": rejected,
            "needs_review_decisions": needs_review,
            "evidence_conflicts_detected": len(conflicts),
            "missing_information_alerts": missing_alerts,
            "average_confidence": avg_confidence,
            "prediction_accuracy": prediction_accuracy,
            "matured_outcomes_count": len(matured),
            "pending_outcome_feedback": pending_feedback,
            "total_evidence_items": len(evidence_all),
        },
        "calibration_status": active_cal.status if active_cal else "INSUFFICIENT_DATA",
        "confidence_distribution": conf_buckets,
        "decision_trends": list(trend_map.values()),
        "outcome_breakdown": outcome_breakdown,
        "recent_decisions": recent_decisions,
        "recent_audit_events": recent_audit_events,
    }


def get_performance_analytics(
    db: Session,
    decision_type: Optional[str] = None,
    min_confidence: Optional[float] = None,
    max_confidence: Optional[float] = None,
    outcome_filter: Optional[str] = None,
    conflict_severity: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
) -> Dict[str, Any]:
    decisions = db.query(Decision).order_by(Decision.created_at.asc()).all()
    conflicts = db.query(Conflict).all()
    outcomes = db.query(Outcome).all()
    evidence_items = db.query(EvidenceItem).filter(EvidenceItem.source_type != "APPLICANT_FORM").all()
    errors = db.query(ErrorAttribution).all()
    cal_versions = db.query(CalibrationVersion).order_by(CalibrationVersion.activated_at.desc()).all()

    outcomes_by_decision: Dict[str, Outcome] = {}
    for o in outcomes:
        outcomes_by_decision[o.decision_id] = o

    conflicts_by_decision: Dict[str, List[Conflict]] = {}
    for c in conflicts:
        if c.decision_id:
            conflicts_by_decision.setdefault(c.decision_id, []).append(c)

    filtered: List[Decision] = []
    for d in decisions:
        if decision_type and d.result != decision_type:
            continue
        if min_confidence is not None and d.confidence_score < min_confidence:
            continue
        if max_confidence is not None and d.confidence_score > max_confidence:
            continue
        if date_from and d.created_at and d.created_at < date_from:
            continue
        if date_to and d.created_at and d.created_at > date_to:
            continue
        if outcome_filter:
            out = outcomes_by_decision.get(d.id)
            if not out or out.actual_outcome != outcome_filter:
                continue
        if conflict_severity:
            d_confs = conflicts_by_decision.get(d.id, [])
            if not any(c.severity == conflict_severity for c in d_confs):
                continue
        filtered.append(d)

    filtered_ids = {d.id for d in filtered}
    filtered_app_ids = {d.application_id for d in filtered}

    # Decision distribution
    dec_counts = Counter(d.result for d in filtered)
    decision_distribution = [{"name": k, "value": v} for k, v in dec_counts.items()]

    # Confidence distribution
    confidence_distribution = [
        {"range": "0-40%", "count": sum(1 for d in filtered if d.confidence_score < 40)},
        {"range": "40-60%", "count": sum(1 for d in filtered if 40 <= d.confidence_score < 60)},
        {"range": "60-80%", "count": sum(1 for d in filtered if 60 <= d.confidence_score < 80)},
        {"range": "80-100%", "count": sum(1 for d in filtered if d.confidence_score >= 80)},
    ]

    # Evidence reliability distribution
    rel_ev = [e for e in evidence_items if e.application_id in filtered_app_ids]
    evidence_reliability_distribution = [
        {"band": "Low (<0.5)", "count": sum(1 for e in rel_ev if e.reliability_score < 0.5)},
        {"band": "Moderate (0.5-0.75)", "count": sum(1 for e in rel_ev if 0.5 <= e.reliability_score < 0.75)},
        {"band": "High (0.75+)", "count": sum(1 for e in rel_ev if e.reliability_score >= 0.75)},
    ]

    # Conflict severity distribution
    rel_confs = [c for c in conflicts if c.decision_id in filtered_ids]
    sev_counts = Counter(c.severity for c in rel_confs)
    conflict_severity_distribution = [
        {"severity": s, "count": sev_counts.get(s, 0)} for s in ["LOW", "MEDIUM", "HIGH", "CRITICAL"]
    ]

    # Missing info frequency
    missing_counts = Counter(
        m.get("field_or_category", "OTHER")
        for d in filtered
        for m in (d.missing_information_json or [])
    )
    missing_trends = [{"category": k, "count": v} for k, v in missing_counts.items()]

    # Prediction vs actual outcome matrix
    pred_vs_actual: List[Dict[str, Any]] = []
    for d in filtered:
        out = outcomes_by_decision.get(d.id)
        if out:
            pred_vs_actual.append(
                {
                    "decision_id": d.id,
                    "predicted": d.result,
                    "confidence": d.confidence_score,
                    "actual": out.actual_outcome,
                    "correct": out.prediction_correct,
                }
            )

    # Error attribution categories
    rel_errors = [e for e in errors if e.decision_id in filtered_ids]
    err_counts = Counter(e.error_category for e in rel_errors)
    error_categories = [{"category": k, "count": v} for k, v in err_counts.items()]

    latest_cal = cal_versions[0] if cal_versions else None

    return {
        "filtered_count": len(filtered),
        "decision_distribution": decision_distribution,
        "confidence_distribution": confidence_distribution,
        "evidence_reliability_distribution": evidence_reliability_distribution,
        "conflict_severity_distribution": conflict_severity_distribution,
        "missing_information_trends": missing_trends,
        "prediction_vs_actual": pred_vs_actual,
        "error_attribution_categories": error_categories,
        "calibration_summary": {
            "latest_version": latest_cal.version_tag if latest_cal else None,
            "status": latest_cal.status if latest_cal else "INSUFFICIENT_DATA",
            "sample_count": latest_cal.sample_count if latest_cal else 0,
            "brier_score": latest_cal.brier_score if latest_cal else None,
            "expected_calibration_error": latest_cal.expected_calibration_error if latest_cal else None,
            "accuracy": latest_cal.accuracy if latest_cal else None,
            "reliability_bins": latest_cal.reliability_bins_json if latest_cal else [],
            "notes": latest_cal.notes if latest_cal else "Calibration data insufficient.",
        },
        "calibration_history": [
            {
                "id": cv.id,
                "version_tag": cv.version_tag,
                "sample_count": cv.sample_count,
                "brier_score": cv.brier_score,
                "ece": cv.expected_calibration_error,
                "accuracy": cv.accuracy,
                "status": cv.status,
                "notes": cv.notes,
                "activated_at": cv.activated_at.isoformat() if cv.activated_at else None,
            }
            for cv in cal_versions
        ],
    }
