from __future__ import annotations

from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.feedback import ErrorAttribution
from app.models.outcome import Outcome


def analyze_and_record_error_attribution(
    db: Session,
    decision: Decision,
    outcome: Outcome,
) -> ErrorAttribution | None:
    """
    When an outcome diverges from a decision (e.g., APPROVE -> FAILURE, or REJECT -> SUCCESS),
    inspect stored evidence, conflicts, missing info, extraction quality, and policy results
    to attribute a cause. Explicitly distinguishes CONFIRMED vs HYPOTHESIS vs INSUFFICIENT_EVIDENCE
    and never invents a root cause when supporting evidence is lacking.
    """
    if outcome.prediction_correct is not False:
        return None

    evidence_items: List[EvidenceItem] = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == decision.application_id)
        .all()
    )
    conflicts: List[Conflict] = (
        db.query(Conflict)
        .filter(Conflict.decision_id == decision.id)
        .all()
    )
    missing_info = decision.missing_information_json or []
    policy_evals = decision.policy_evaluations_json or []

    expected_result = "REJECT or NEEDS_REVIEW" if decision.result == "APPROVE" else "APPROVE"
    actual_result = outcome.actual_outcome
    supporting: List[Dict[str, Any]] = []

    notes_lower = (outcome.feedback_notes or "").lower()

    # Check signals systematically in order of evidentiary strength
    low_extract = [e for e in evidence_items if e.source_type != "APPLICANT_FORM" and e.extraction_confidence < 0.65]
    unverified_high_weight = [
        e for e in evidence_items
        if e.source_type != "APPLICANT_FORM" and e.verification_status in {"UPLOADED", "PARSED"}
    ]
    dismissed_or_low_conflicts = [c for c in conflicts if c.severity in {"LOW", "MEDIUM"} or c.resolution_status == "DISMISSED"]

    if "external" in notes_lower or "layoff" in notes_lower or "medical" in notes_lower or "macro" in notes_lower:
        category = "UNEXPECTED_EXTERNAL_EVENT"
        certainty = "HYPOTHESIS"
        severity = "MEDIUM"
        root_cause = "Post-decision external shock indicated in outcome feedback notes."
        explanation = (
            "Outcome notes reference an external post-origination event (e.g., job loss or macro shock) "
            "that was not observable in pre-decision evidence."
        )
        action = "Track stress-test income buffer requirements and capture external shock tags separately from model errors."
        supporting.append({"type": "feedback_notes", "excerpt": outcome.feedback_notes})

    elif "fabricated" in notes_lower or "fraud" in notes_lower or "forged" in notes_lower or "inaccurate source" in notes_lower:
        category = "INCORRECT_SOURCE_INFO"
        certainty = "CONFIRMED"
        severity = "CRITICAL"
        root_cause = "Underlying submitted source document contained inaccurate or falsified figures."
        explanation = (
            "Outcome investigation indicates source records used at underwriting did not reflect true applicant finances."
        )
        action = "Require independent issuer verification (bank API / tax portal) before marking financial docs verified."
        supporting.append({"type": "feedback_notes", "excerpt": outcome.feedback_notes})

    elif missing_info:
        category = "MISSING_EVIDENCE"
        certainty = "CONFIRMED" if len(missing_info) >= 2 else "HYPOTHESIS"
        severity = "HIGH"
        root_cause = f"Decision proceeded despite {len(missing_info)} identified missing evidence gap(s)."
        explanation = (
            f"Missing evidence items ({', '.join(m.get('field_or_category', '?') for m in missing_info)}) "
            f"left key risk dimensions uncorroborated prior to {decision.result}."
        )
        action = "Tighten POL-003 mandatory evidence coverage rules so missing critical documents block approval."
        supporting.extend(missing_info)

    elif low_extract:
        category = "INCORRECT_EXTRACTION"
        certainty = "HYPOTHESIS"
        severity = "HIGH"
        root_cause = "Low-confidence document parsing may have misread financial figures."
        explanation = (
            f"{len(low_extract)} evidence item(s) had extraction confidence below 65% "
            f"({', '.join(e.source_name for e in low_extract)})."
        )
        action = "Route documents with extraction confidence < 0.70 to mandatory human extraction review."
        supporting.extend(
            [{"evidence_id": e.id, "source_name": e.source_name, "extraction_confidence": e.extraction_confidence} for e in low_extract]
        )

    elif dismissed_or_low_conflicts:
        category = "CONFLICT_DETECTION_FAILURE"
        certainty = "CONFIRMED"
        severity = "HIGH"
        root_cause = "Detected conflict was weighted too softly or dismissed prior to approval."
        explanation = (
            f"Conflict(s) ({', '.join(c.title for c in dismissed_or_low_conflicts)}) existed at decision time "
            f"but did not prevent {decision.result}."
        )
        action = "Lower conflict escalation threshold so numerical or disclosure conflicts trigger NEEDS_REVIEW."
        supporting.extend(
            [{"conflict_id": c.id, "title": c.title, "severity": c.severity} for c in dismissed_or_low_conflicts]
        )

    elif decision.confidence_score >= 80.0 and decision.calibration_status == "INSUFFICIENT_DATA":
        category = "CONFIDENCE_OVERESTIMATION"
        certainty = "HYPOTHESIS"
        severity = "HIGH"
        root_cause = "Uncalibrated high confidence score overestimated reliability prior to calibration maturity."
        explanation = (
            f"Decision carried {decision.confidence_score:.1f}% confidence under uncalibrated priors "
            f"while relying on {len(unverified_high_weight)} non-independently-verified document(s)."
        )
        action = "Apply isotonic confidence calibration once sufficient matured outcomes are collected and cap unverified doc scores."
        supporting.append({"confidence_score": decision.confidence_score, "calibration_status": decision.calibration_status})

    elif unverified_high_weight:
        category = "INCORRECT_RELIABILITY_ASSESSMENT"
        certainty = "HYPOTHESIS"
        severity = "MEDIUM"
        root_cause = "Parsed-only documents were assigned higher effective trust than warranted without issuer verification."
        explanation = (
            f"{len(unverified_high_weight)} evidence item(s) remained at PARSED/UPLOADED status rather than INDEPENDENTLY_VERIFIED."
        )
        action = "Reduce reliability weight of unverified PDF/TXT documents in provenance scoring."
        supporting.extend(
            [{"evidence_id": e.id, "source_name": e.source_name, "reliability_score": e.reliability_score} for e in unverified_high_weight]
        )

    elif any(p.get("result") == "WARNING" for p in policy_evals):
        category = "POLICY_EVALUATION_ERROR"
        certainty = "HYPOTHESIS"
        severity = "MEDIUM"
        warns = [p for p in policy_evals if p.get("result") == "WARNING"]
        root_cause = "Warning-level policy breach was not escalated to a mandatory block."
        explanation = f"Policy warnings ({', '.join(w.get('policy_code', '') for w in warns)}) were advisory only."
        action = "Consider upgrading repeatedly predictive warning policies to MANDATORY."
        supporting.extend(warns)

    else:
        category = "UNKNOWN_CAUSE"
        certainty = "INSUFFICIENT_EVIDENCE"
        severity = "LOW"
        root_cause = "Insufficient evidence to isolate a specific technical failure mode."
        explanation = (
            "All documentary categories were present without flagged extraction errors or unresolved conflicts. "
            "Further manual post-mortem review is required rather than speculating a cause."
        )
        action = "Conduct manual credit post-mortem and attach outcome supporting evidence."

    attribution = ErrorAttribution(
        decision_id=decision.id,
        outcome_id=outcome.id,
        expected_result=expected_result,
        actual_result=actual_result,
        error_category=category,
        attribution_certainty=certainty,
        severity=severity,
        supporting_evidence_json=supporting,
        likely_root_cause=root_cause,
        explanation=explanation,
        recommended_corrective_action=action,
        is_demo=decision.is_demo,
    )
    db.add(attribution)
    db.flush()
    return attribution
