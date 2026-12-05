from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.application import Application
from app.models.conflict import Conflict
from app.models.evidence import EvidenceItem
from app.schemas.evidence import (
    ConflictResponse,
    ConflictUpdateRequest,
    EvidenceCategory,
    EvidenceResponse,
    EvidenceVerifyRequest,
)
from app.services.evidence_service import ingest_uploaded_evidence, update_evidence_verification

router = APIRouter(tags=["Evidence & Conflicts"])


@router.post("/evidence/upload", response_model=EvidenceResponse, status_code=status.HTTP_201_CREATED)
async def upload_evidence(
    application_id: str = Form(...),
    category: EvidenceCategory = Form(...),
    source_name: str = Form(default=""),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    app_obj = db.query(Application).filter(Application.id == application_id).first()
    if not app_obj:
        raise HTTPException(status_code=404, detail="Application not found.")

    content_bytes = await file.read()
    item = ingest_uploaded_evidence(
        db=db,
        application=app_obj,
        category=category,
        source_name=source_name.strip() or (file.filename or "Uploaded Document"),
        filename=file.filename or "document.txt",
        mime_type=file.content_type,
        content_bytes=content_bytes,
    )
    return EvidenceResponse.model_validate(item)


@router.get("/evidence", response_model=List[EvidenceResponse])
def list_all_evidence(
    category: Optional[str] = None,
    verification_status: Optional[str] = None,
    include_form_claims: bool = False,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(EvidenceItem)
    if not include_form_claims:
        q = q.filter(EvidenceItem.source_type != "APPLICANT_FORM")
    if category:
        q = q.filter(EvidenceItem.category == category)
    if verification_status:
        q = q.filter(EvidenceItem.verification_status == verification_status)
    items = q.order_by(EvidenceItem.upload_timestamp.desc()).offset(offset).limit(limit).all()
    return [EvidenceResponse.model_validate(i) for i in items]


@router.get("/evidence/{evidence_id}", response_model=EvidenceResponse)
def get_evidence(evidence_id: str, db: Session = Depends(get_db)):
    item = db.query(EvidenceItem).filter(EvidenceItem.id == evidence_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Evidence item not found.")
    return EvidenceResponse.model_validate(item)


@router.patch("/evidence/{evidence_id}/verify", response_model=EvidenceResponse)
def verify_evidence(evidence_id: str, payload: EvidenceVerifyRequest, db: Session = Depends(get_db)):
    item = db.query(EvidenceItem).filter(EvidenceItem.id == evidence_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Evidence item not found.")
    updated = update_evidence_verification(db, item, payload.verification_status, payload.note)
    return EvidenceResponse.model_validate(updated)


@router.get("/applications/{application_id}/evidence", response_model=List[EvidenceResponse])
def get_application_evidence(application_id: str, db: Session = Depends(get_db)):
    app_obj = db.query(Application).filter(Application.id == application_id).first()
    if not app_obj:
        raise HTTPException(status_code=404, detail="Application not found.")
    items = (
        db.query(EvidenceItem)
        .filter(EvidenceItem.application_id == application_id)
        .order_by(EvidenceItem.upload_timestamp.asc())
        .all()
    )
    return [EvidenceResponse.model_validate(i) for i in items]


@router.get("/conflicts", response_model=List[ConflictResponse])
def list_conflicts(
    severity: Optional[str] = None,
    resolution_status: Optional[str] = None,
    application_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Conflict)
    if severity:
        q = q.filter(Conflict.severity == severity)
    if resolution_status:
        q = q.filter(Conflict.resolution_status == resolution_status)
    if application_id:
        q = q.filter(Conflict.application_id == application_id)
    rows = q.order_by(Conflict.created_at.desc()).all()
    return [ConflictResponse.model_validate(r) for r in rows]


@router.patch("/conflicts/{conflict_id}", response_model=ConflictResponse)
def update_conflict_status(conflict_id: str, payload: ConflictUpdateRequest, db: Session = Depends(get_db)):
    conflict = db.query(Conflict).filter(Conflict.id == conflict_id).first()
    if not conflict:
        raise HTTPException(status_code=404, detail="Conflict not found.")
    conflict.resolution_status = payload.resolution_status
    db.commit()
    db.refresh(conflict)
    return ConflictResponse.model_validate(conflict)
