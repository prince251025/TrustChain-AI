from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, Tuple

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.feedback import CalibrationVersion, ErrorAttribution, FeedbackEvent
from app.models.outcome import Outcome
from app.services.audit_service import create_audit_record
from app.services.calibration_service import recalculate_calibration
from app.services.error_attribution_service import analyze_and_record_error_attribution


def evaluate_prediction_correctness(decision_result: str, actual_outcome: str) -> Tuple[Optional[bool], bool]:
    """
    Determine whether the original decision matched reality and whether it is eligible
    for supervised calibration learning.
    - PENDING / UNKNOWN -> (None, False)
    - APPROVE + SUCCESS -> (True, True)
    - APPROVE + FAILURE -> (False, True)
    - APPROVE + PARTIAL_SUCCESS -> (False, True) (partial default/delay counts as imperfect approval)
    - REJECT + FAILURE -> (True, True)
    - REJECT + SUCCESS -> (False, True)
    - NEEDS_REVIEW + SUCCESS -> (True, False) (review itself wasn't an automated approve/reject prediction)
    - NEEDS_REVIEW + FAILURE -> (True, False) (catching risky case for review is protective; excluded from binary approve/reject calibration unless labeled)
    """
    if actual_outcome in {"PENDING", "UNKNOWN"}:
        return None, False

    if decision_result == "APPROVE":
        return (actual_outcome == "SUCCESS"), True

    if decision_result == "REJECT":
        if actual_outcome == "FAILURE":
            return True, True
        if actual_outcome == "SUCCESS":
            return False, True
        return False, True

    # NEEDS_REVIEW: protective escalation; record outcome without claiming binary prediction error unless explicitly failed
    if actual_outcome == "FAILURE":
        return True, False
    return True, False


def submit_outcome_feedback(
    db: Session,
    decision: Decision,
    actual_outcome: str,
    outcome_date: Optional[datetime],
    observation_period_days: int,
    repayment_status: str,
    financial_loss: float,
    feedback_notes: str,
    supporting_evidence_ref: Optional[str],
    is_demo: Optional[bool] = None,
) -> Tuple[Outcome, Optional[ErrorAttribution], CalibrationVersion]:
    """
    Controlled learning process:
      1. Record immutable FeedbackEvent + Outcome record (never mutating original Decision result)
      2. Evaluate prediction correctness & learning eligibility
      3. Run error attribution if prediction diverged from actual outcome
      4. Recalculate versioned calibration metrics (only activating when sufficient samples exist)
      5. Append a chained audit event capturing the outcome and attribution
    """
    pred_correct, eligible = evaluate_prediction_correctness(decision.result, actual_outcome)
    now = datetime.now(timezone.utc)

    outcome = Outcome(
        decision_id=decision.id,
        actual_outcome=actual_outcome,
        outcome_date=outcome_date or now,
        observation_period_days=observation_period_days,
        repayment_status=repayment_status,
        financial_loss=financial_loss,
        feedback_notes=feedback_notes,
        supporting_evidence_ref=supporting_evidence_ref,
        prediction_correct=pred_correct,
        eligible_for_learning=eligible,
        is_demo=decision.is_demo if is_demo is None else is_demo,
    )
    db.add(outcome)
    db.flush()

    event = FeedbackEvent(
        decision_id=decision.id,
        outcome_id=outcome.id,
        event_type="OUTCOME_SUBMITTED",
        event_payload_json={
            "decision_result": decision.result,
            "predicted_confidence": decision.confidence_score,
            "actual_outcome": actual_outcome,
            "repayment_status": repayment_status,
            "financial_loss": financial_loss,
            "prediction_correct": pred_correct,
            "eligible_for_learning": eligible,
            "notes": feedback_notes,
        },
    )
    db.add(event)
    db.flush()

    attribution = analyze_and_record_error_attribution(db, decision, outcome)
    cal_version = recalculate_calibration(db)

    application = db.query(Application).filter(Application.id == decision.application_id).first()
    evidence_items = db.query(EvidenceItem).filter(EvidenceItem.application_id == decision.application_id).all()
    conflicts = db.query(Conflict).filter(Conflict.decision_id == decision.id).all()

    outcome_dict = {
        "outcome_id": outcome.id,
        "actual_outcome": outcome.actual_outcome,
        "repayment_status": outcome.repayment_status,
        "financial_loss": outcome.financial_loss,
        "prediction_correct": outcome.prediction_correct,
        "eligible_for_learning": outcome.eligible_for_learning,
        "outcome_date": outcome.outcome_date.isoformat(),
        "feedback_notes": outcome.feedback_notes,
    }
    err_dict = (
        {
            "error_id": attribution.id,
            "error_category": attribution.error_category,
            "attribution_certainty": attribution.attribution_certainty,
            "severity": attribution.severity,
            "likely_root_cause": attribution.likely_root_cause,
            "recommended_corrective_action": attribution.recommended_corrective_action,
        }
        if attribution
        else None
    )

    if application:
        create_audit_record(
            db=db,
            application=application,
            decision=decision,
            evidence_items=evidence_items,
            conflicts=conflicts,
            event_type="OUTCOME_RECORDED",
            outcome_dict=outcome_dict,
            error_attribution_dict=err_dict,
        )

    db.commit()
    db.refresh(outcome)
    if attribution:
        db.refresh(attribution)
    return outcome, attribution, cal_version
