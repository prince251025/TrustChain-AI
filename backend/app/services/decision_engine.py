from __future__ import annotations

from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.services.audit_service import create_audit_record
from app.services.confidence_engine import calculate_confidence
from app.services.conflict_engine import detect_conflicts, detect_missing_information
from app.services.evidence_service import ensure_applicant_form_evidence
from app.services.llm_provider import generate_explanation
from app.services.policy_engine import evaluate_policies


def run_decision_pipeline(db: Session, application: Application) -> Decision:
    """
    Execute the full 9-stage self-auditing decision pipeline:
      1. Collect evidence (including baseline unverified application claims)
      2. Extract & normalize facts (already parsed on upload; aggregate here)
      3. Check source reliability & provenance
      4. Detect conflicts across sources
      5. Evaluate missing information
      6. Apply configurable policies
      7. Calculate explainable confidence
      8. Generate explainable decision (APPROVE / REJECT / NEEDS_REVIEW)
      9. Create tamper-evident audit trail record
    """
    ensure_applicant_form_evidence(db, application)
    evidence_items: List[EvidenceItem] = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == application.id)
        .order_by(EvidenceItem.upload_timestamp.asc())
        .all()
    )

    # Clear prior unresolved auto-detected conflicts for fresh re-evaluation on this application
    db.query(Conflict).filter(
        Conflict.application_id == application.id,
        Conflict.decision_id.is_(None),
    ).delete(synchronize_session=False)
    db.flush()

    conflicts = detect_conflicts(application, evidence_items)
    for c in conflicts:
        db.add(c)
    db.flush()

    missing_info = detect_missing_information(application, evidence_items)
    policy_evals, policy_version_snapshot = evaluate_policies(
        db=db,
        application=application,
        evidence_items=evidence_items,
        conflicts=conflicts,
        missing_info=missing_info,
    )
    confidence = calculate_confidence(
        db=db,
        evidence_items=evidence_items,
        conflicts=conflicts,
        missing_info=missing_info,
    )

    # Determine final decision cleanly & safely
    mandatory_failures = [
        p for p in policy_evals if p["severity"] == "MANDATORY" and p["result"] == "FAIL"
    ]
    mandatory_codes = {p["policy_code"] for p in mandatory_failures}
    warning_hits = [p for p in policy_evals if p["result"] == "WARNING"]

    high_or_crit_conflicts = [
        c for c in conflicts
        if c.severity in {"HIGH", "CRITICAL"} and c.resolution_status in {"UNRESOLVED", "UNDER_REVIEW"}
    ]
    critical_missing = [m for m in missing_info if m.get("severity") in {"HIGH", "CRITICAL"}]

    # Risk-rejection policies (Credit Score, DTI, Prior Default) vs Review-triggering policies (Missing Docs, High Conflicts)
    hard_rejection_codes = {"POL-001", "POL-002", "POL-007"}
    hard_rejections = [p for p in mandatory_failures if p["policy_code"] in hard_rejection_codes]

    if hard_rejections and not high_or_crit_conflicts and not critical_missing:
        final_result = "REJECT"
    elif high_or_crit_conflicts or critical_missing or mandatory_codes.intersection({"POL-003", "POL-004"}):
        # If there is ALSO a severe hard rejection (e.g. score < 650 AND missing docs), REJECT if credit/default is confirmed by reliable source, else NEEDS_REVIEW
        confirmed_hard = [
            p for p in hard_rejections
            if p["policy_code"] in {"POL-001", "POL-007"}
            and any(e.category == "CREDIT" and e.reliability_score >= 0.75 for e in evidence_items)
        ]
        if confirmed_hard and not high_or_crit_conflicts:
            final_result = "REJECT"
        else:
            final_result = "NEEDS_REVIEW"
    elif mandatory_failures:
        final_result = "REJECT"
    elif confidence["level"] == "LOW" or len(warning_hits) >= 2:
        final_result = "NEEDS_REVIEW"
    else:
        final_result = "APPROVE"

    # Build explainable reasoning factors, risk indicators, uncertainty, and recommended actions
    reasoning_factors: List[Dict[str, Any]] = []
    risk_indicators: List[Dict[str, Any]] = []
    uncertainty: List[str] = []
    recommended_actions: List[str] = []

    doc_count = sum(1 for e in evidence_items if e.source_type != "APPLICANT_FORM")
    reasoning_factors.append(
        {
            "title": "Evidence Coverage & Provenance",
            "impact": "POSITIVE" if doc_count >= 3 else "NEUTRAL" if doc_count >= 1 else "NEGATIVE",
            "detail": f"Evaluated {doc_count} documentary source(s) plus self-reported application claims.",
        }
    )

    for p in policy_evals:
        if p["result"] == "PASS":
            reasoning_factors.append(
                {"title": p["name"], "impact": "POSITIVE", "detail": p["explanation"]}
            )
        elif p["result"] in {"FAIL", "WARNING"}:
            reasoning_factors.append(
                {
                    "title": f"{p['name']} ({p['result']})",
                    "impact": "NEGATIVE",
                    "detail": p["explanation"],
                }
            )
            risk_indicators.append(
                {
                    "indicator": p["name"],
                    "severity": "HIGH" if p["severity"] == "MANDATORY" else "MEDIUM",
                    "detail": p["explanation"],
                }
            )

    for c in conflicts:
        risk_indicators.append(
            {
                "indicator": c.title,
                "severity": c.severity,
                "detail": c.explanation,
            }
        )
        uncertainty.append(f"{c.conflict_category}: {c.title} ({c.severity})")
        recommended_actions.append(c.recommended_action)

    for m in missing_info:
        uncertainty.append(f"Missing {m['field_or_category']}: {m['description']}")
        recommended_actions.append(m["recommended_action"])

    if not recommended_actions:
        if final_result == "APPROVE":
            recommended_actions.append("Proceed with standard loan disbursement and schedule 6-month outcome tracking.")
        elif final_result == "REJECT":
            recommended_actions.append("Issue transparent adverse-action notice citing failed mandatory lending policies.")
        else:
            recommended_actions.append("Assign to credit risk officer for manual document verification.")

    explanation, llm_enhanced = generate_explanation(
        applicant_name=application.applicant_name,
        result=final_result,
        confidence_score=confidence["score"],
        confidence_level=confidence["level"],
        reasoning_factors=reasoning_factors,
        conflicts_count=len(conflicts),
        missing_count=len(missing_info),
        mandatory_failures=[p["name"] for p in mandatory_failures],
    )

    decision = Decision(
        application_id=application.id,
        result=final_result,
        confidence_score=confidence["score"],
        confidence_level=confidence["level"],
        calibration_status=confidence["calibration_status"],
        calibrated_confidence=confidence["calibrated_score"],
        confidence_breakdown_json=confidence["breakdown"],
        reasoning_factors_json=reasoning_factors,
        missing_information_json=missing_info,
        policy_evaluations_json=policy_evals,
        risk_indicators_json=risk_indicators,
        recommended_actions_json=list(dict.fromkeys(recommended_actions)),
        uncertainty_json=uncertainty,
        explanation=explanation,
        llm_enhanced=llm_enhanced,
        model_version="trustchain-engine-v1.0.0",
        policy_version_snapshot=policy_version_snapshot,
        calibration_version_id=confidence["calibration_version_id"],
        is_demo=application.is_demo,
    )
    db.add(decision)
    db.flush()

    for c in conflicts:
        c.decision_id = decision.id

    application.status = "DECIDED"
    db.flush()

    create_audit_record(
        db=db,
        application=application,
        decision=decision,
        evidence_items=evidence_items,
        conflicts=conflicts,
        event_type="DECISION_CREATED",
    )

    db.commit()
    db.refresh(decision)
    return decision
