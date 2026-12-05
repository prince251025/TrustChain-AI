from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.application import Application
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.schemas.application import ApplicationCreate, ApplicationResponse
from app.services.evidence_service import ensure_applicant_form_evidence

router = APIRouter(prefix="/applications", tags=["Applications"])


def _enrich_app(db: Session, app_obj: Application) -> ApplicationResponse:
    ev_count = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == app_obj.id, EvidenceItem.source_type != "APPLICANT_FORM")
        .count()
    )
    latest_dec = (
        db.query(Decision)
        .filter(Decision.application_id == app_obj.id)
        .order_by(Decision.created_at.desc())
        .first()
    )
    data = ApplicationResponse.model_validate(app_obj)
    data.evidence_count = ev_count
    data.latest_decision_id = latest_dec.id if latest_dec else None
    data.latest_decision_result = latest_dec.result if latest_dec else None
    return data


@router.post("", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
def create_application(payload: ApplicationCreate, db: Session = Depends(get_db)):
    app_code = payload.application_code or f"APP-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{str(uuid.uuid4())[:6].upper()}"
    existing = db.query(Application).filter(Application.application_code == app_code).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Application code '{app_code}' already exists.")

    app_obj = Application(
        application_code=app_code,
        applicant_name=payload.applicant_name.strip(),
        requested_amount=payload.requested_amount,
        monthly_income=payload.monthly_income,
        employment_type=payload.employment_type,
        employment_duration_months=payload.employment_duration_months,
        credit_score=payload.credit_score,
        existing_debt=payload.existing_debt,
        previous_repayment_status=payload.previous_repayment_status,
        application_date=payload.application_date or datetime.now(timezone.utc),
        status="DRAFT",
        is_demo=False,
    )
    db.add(app_obj)
    db.flush()
    ensure_applicant_form_evidence(db, app_obj)
    db.commit()
    db.refresh(app_obj)
    return _enrich_app(db, app_obj)


@router.get("", response_model=List[ApplicationResponse])
def list_applications(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    is_demo: Optional[bool] = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(Application)
    if status_filter:
        q = q.filter(Application.status == status_filter)
    if is_demo is not None:
        q = q.filter(Application.is_demo.is_(is_demo))
    apps = q.order_by(Application.created_at.desc()).offset(offset).limit(limit).all()
    return [_enrich_app(db, a) for a in apps]


@router.get("/{application_id}", response_model=ApplicationResponse)
def get_application(application_id: str, db: Session = Depends(get_db)):
    app_obj = db.query(Application).filter(Application.id == application_id).first()
    if not app_obj:
        raise HTTPException(status_code=404, detail="Application not found.")
    return _enrich_app(db, app_obj)
