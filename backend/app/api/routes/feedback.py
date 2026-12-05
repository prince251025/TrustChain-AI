from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.application import Application
from app.models.decision import Decision
from app.models.feedback import CalibrationVersion, ErrorAttribution
from app.models.outcome import Outcome
from app.schemas.outcome import (
    CalibrationVersionResponse,
    ErrorAttributionResponse,
    FeedbackCreateRequest,
    OutcomeResponse,
)
from app.services.feedback_service import submit_outcome_feedback

router = APIRouter(tags=["Outcome Feedback & Error Attribution"])


def _enrich_outcome(db: Session, o: Outcome) -> OutcomeResponse:
    dec = db.query(Decision).filter(Decision.id == o.decision_id).first()
    app_obj = db.query(Application).filter(Application.id == dec.application_id).first() if dec else None
    resp = OutcomeResponse.model_validate(o)
    resp.predicted_result = dec.result if dec else None
    resp.predicted_confidence = dec.confidence_score if dec else None
    resp.applicant_name = app_obj.applicant_name if app_obj else None
    resp.application_code = app_obj.application_code if app_obj else None
    return resp


def _enrich_error(db: Session, err: ErrorAttribution) -> ErrorAttributionResponse:
    dec = db.query(Decision).filter(Decision.id == err.decision_id).first()
    app_obj = db.query(Application).filter(Application.id == dec.application_id).first() if dec else None
    resp = ErrorAttributionResponse.model_validate(err)
    resp.applicant_name = app_obj.applicant_name if app_obj else None
    resp.application_code = app_obj.application_code if app_obj else None
    return resp


@router.post("/feedback", status_code=status.HTTP_201_CREATED)
def create_feedback(payload: FeedbackCreateRequest, db: Session = Depends(get_db)):
    dec = db.query(Decision).filter(Decision.id == payload.decision_id).first()
    if not dec:
        raise HTTPException(status_code=404, detail="Decision not found.")

    outcome, attribution, cal_version = submit_outcome_feedback(
        db=db,
        decision=dec,
        actual_outcome=payload.actual_outcome,
        outcome_date=payload.outcome_date,
        observation_period_days=payload.observation_period_days,
        repayment_status=payload.repayment_status,
        financial_loss=payload.financial_loss,
        feedback_notes=payload.feedback_notes,
        supporting_evidence_ref=payload.supporting_evidence_ref,
    )
    return {
        "outcome": _enrich_outcome(db, outcome),
        "error_attribution": _enrich_error(db, attribution) if attribution else None,
        "calibration": CalibrationVersionResponse.model_validate(cal_version),
    }


@router.get("/feedback", response_model=List[OutcomeResponse])
def list_feedback(
    actual_outcome: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    db: Session = Depends(get_db),
):
    q = db.query(Outcome)
    if actual_outcome:
        q = q.filter(Outcome.actual_outcome == actual_outcome)
    rows = q.order_by(Outcome.created_at.desc()).limit(limit).all()
    return [_enrich_outcome(db, o) for o in rows]


@router.get("/decisions/{decision_id}/outcome", response_model=List[OutcomeResponse])
def get_decision_outcomes(decision_id: str, db: Session = Depends(get_db)):
    dec = db.query(Decision).filter(Decision.id == decision_id).first()
    if not dec:
        raise HTTPException(status_code=404, detail="Decision not found.")
    rows = db.query(Outcome).filter(Outcome.decision_id == decision_id).order_by(Outcome.created_at.desc()).all()
    return [_enrich_outcome(db, o) for o in rows]


@router.get("/errors", response_model=List[ErrorAttributionResponse])
def list_error_attributions(
    error_category: Optional[str] = None,
    severity: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(ErrorAttribution)
    if error_category:
        q = q.filter(ErrorAttribution.error_category == error_category)
    if severity:
        q = q.filter(ErrorAttribution.severity == severity)
    rows = q.order_by(ErrorAttribution.created_at.desc()).all()
    return [_enrich_error(db, r) for r in rows]


@router.get("/calibration", response_model=List[CalibrationVersionResponse])
def list_calibration_versions(db: Session = Depends(get_db)):
    rows = db.query(CalibrationVersion).order_by(CalibrationVersion.activated_at.desc()).all()
    return [CalibrationVersionResponse.model_validate(r) for r in rows]
