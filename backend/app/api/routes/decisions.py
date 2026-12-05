from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.application import Application
from app.models.audit import AuditRecord
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.outcome import Outcome
from app.schemas.audit import AuditRecordResponse
from app.schemas.decision import AnalyzeDecisionRequest, DecisionResponse
from app.schemas.evidence import ConflictResponse
from app.services.decision_engine import run_decision_pipeline

router = APIRouter(prefix="/decisions", tags=["Decisions"])


def _enrich_decision(db: Session, dec: Decision) -> DecisionResponse:
    app_obj = db.query(Application).filter(Application.id == dec.application_id).first()
    conflicts_count = db.query(Conflict).filter(Conflict.decision_id == dec.id).count()
    evidence_count = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == dec.application_id, EvidenceItem.source_type != "APPLICANT_FORM")
        .count()
    )
    latest_out = (
        db.query(Outcome)
        .filter(Outcome.decision_id == dec.id)
        .order_by(Outcome.created_at.desc())
        .first()
    )
    resp = DecisionResponse.model_validate(dec)
    resp.applicant_name = app_obj.applicant_name if app_obj else None
    resp.application_code = app_obj.application_code if app_obj else None
    resp.requested_amount = app_obj.requested_amount if app_obj else None
    resp.conflicts_count = conflicts_count
    resp.evidence_count = evidence_count
    resp.latest_outcome = latest_out.actual_outcome if latest_out else None
    return resp


@router.post("/analyze", response_model=DecisionResponse, status_code=status.HTTP_201_CREATED)
def analyze_decision(payload: AnalyzeDecisionRequest, db: Session = Depends(get_db)):
    app_obj = db.query(Application).filter(Application.id == payload.application_id).first()
    if not app_obj:
        raise HTTPException(status_code=404, detail="Application not found.")
    decision = run_decision_pipeline(db, app_obj)
    return _enrich_decision(db, decision)


@router.get("", response_model=List[DecisionResponse])
def list_decisions(
    result: Optional[str] = None,
    confidence_level: Optional[str] = None,
    has_conflicts: Optional[bool] = None,
    has_missing_info: Optional[bool] = None,
    search: Optional[str] = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(Decision)
    if result:
        q = q.filter(Decision.result == result)
    if confidence_level:
        q = q.filter(Decision.confidence_level == confidence_level)

    decisions = q.order_by(Decision.created_at.desc()).all()
    enriched = [_enrich_decision(db, d) for d in decisions]

    if has_conflicts is True:
        enriched = [d for d in enriched if d.conflicts_count > 0]
    elif has_conflicts is False:
        enriched = [d for d in enriched if d.conflicts_count == 0]

    if has_missing_info is True:
        enriched = [d for d in enriched if len(d.missing_information_json) > 0]

    if search:
        s = search.lower().strip()
        enriched = [
            d for d in enriched
            if s in (d.applicant_name or "").lower()
            or s in (d.application_code or "").lower()
            or s in d.id.lower()
        ]

    return enriched[offset : offset + limit]


@router.get("/{decision_id}", response_model=DecisionResponse)
def get_decision(decision_id: str, db: Session = Depends(get_db)):
    dec = db.query(Decision).filter(Decision.id == decision_id).first()
    if not dec:
        raise HTTPException(status_code=404, detail="Decision not found.")
    return _enrich_decision(db, dec)


@router.get("/{decision_id}/conflicts", response_model=List[ConflictResponse])
def get_decision_conflicts(decision_id: str, db: Session = Depends(get_db)):
    dec = db.query(Decision).filter(Decision.id == decision_id).first()
    if not dec:
        raise HTTPException(status_code=404, detail="Decision not found.")
    rows = db.query(Conflict).filter(Conflict.decision_id == decision_id).all()
    return [ConflictResponse.model_validate(r) for r in rows]


@router.get("/{decision_id}/audit", response_model=AuditRecordResponse)
def get_decision_audit(decision_id: str, db: Session = Depends(get_db)):
    record = (
        db.query(AuditRecord)
        .filter(AuditRecord.decision_id == decision_id)
        .order_by(AuditRecord.sequence_number.desc())
        .first()
    )
    if not record:
        raise HTTPException(status_code=404, detail="Audit record not found for decision.")
    return AuditRecordResponse.model_validate(record)
