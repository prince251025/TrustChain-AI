from __future__ import annotations

import json
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.audit import AuditRecord
from app.schemas.audit import AuditRecordResponse, AuditVerificationResponse
from app.services.audit_service import verify_audit_integrity

router = APIRouter(prefix="/audit", tags=["Audit Trails"])


@router.get("", response_model=List[AuditRecordResponse])
def list_audit_records(
    decision_id: Optional[str] = None,
    event_type: Optional[str] = None,
    limit: int = Query(default=100, ge=1, le=300),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    q = db.query(AuditRecord)
    if decision_id:
        q = q.filter(AuditRecord.decision_id == decision_id)
    if event_type:
        q = q.filter(AuditRecord.event_type == event_type)
    rows = q.order_by(AuditRecord.sequence_number.desc()).offset(offset).limit(limit).all()
    return [AuditRecordResponse.model_validate(r) for r in rows]


@router.post("/verify/{audit_id}", response_model=AuditVerificationResponse)
def verify_audit(audit_id: str, db: Session = Depends(get_db)):
    result = verify_audit_integrity(db, audit_id)
    if not result:
        raise HTTPException(status_code=404, detail="Audit record not found.")
    return AuditVerificationResponse(**result)


@router.get("/{audit_id}/export")
def export_audit_json(audit_id: str, db: Session = Depends(get_db)):
    record = db.query(AuditRecord).filter(AuditRecord.id == audit_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Audit record not found.")

    export_doc = {
        "audit_id": record.id,
        "sequence_number": record.sequence_number,
        "event_type": record.event_type,
        "previous_hash": record.previous_hash,
        "record_hash": record.record_hash,
        "created_at": record.created_at.isoformat() if record.created_at else None,
        "payload": record.payload_json,
    }
    content = json.dumps(export_doc, indent=2, default=str)
    return Response(
        content=content,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="trustchain-audit-{record.id[:8]}.json"'},
    )


@router.get("/{audit_id}/report")
def export_audit_report_markdown(audit_id: str, db: Session = Depends(get_db)):
    record = db.query(AuditRecord).filter(AuditRecord.id == audit_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Audit record not found.")

    p = record.payload_json or {}
    inp = p.get("input_summary", {})
    dec = p.get("decision", {})
    conf = p.get("confidence", {})
    verif = verify_audit_integrity(db, audit_id)

    lines = [
        f"# TrustChain AI — Decision Audit Report",
        f"",
        f"- **Audit ID:** `{record.id}`",
        f"- **Decision ID:** `{record.decision_id}`",
        f"- **Application Code:** `{p.get('application_code', '')}`",
        f"- **Timestamp:** `{p.get('created_at', '')}`",
        f"- **Integrity Status:** `{'VERIFIED' if verif and verif['overall_valid'] else 'FAILED'}` (Seq #{record.sequence_number})",
        f"- **Record SHA-256:** `{record.record_hash}`",
        f"- **Previous Hash:** `{record.previous_hash}`",
        f"",
        f"## 1. Decision Summary",
        f"- **Applicant:** {inp.get('applicant_name', 'N/A')}",
        f"- **Requested Loan:** ₹{inp.get('requested_amount', 0):,.2f}",
        f"- **Result:** **{dec.get('result', 'N/A')}**",
        f"- **Confidence:** {conf.get('score', 0)}% ({conf.get('level', 'N/A')}) — Calibration: `{conf.get('calibration_status', 'INSUFFICIENT_DATA')}`",
        f"- **Explanation:** {dec.get('explanation', '')}",
        f"",
        f"## 2. Evidence Used ({len(p.get('evidence_used', []))})",
    ]
    for ev in p.get("evidence_used", []):
        lines.append(
            f"- **{ev.get('source_name')}** [{ev.get('category')}] — Status: `{ev.get('verification_status')}`, "
            f"Type: `{ev.get('fact_type')}`, Reliability: `{ev.get('reliability_score')}`"
        )

    lines.extend(["", f"## 3. Conflicts Detected ({len(p.get('conflicting_evidence', []))})"])
    for c in p.get("conflicting_evidence", []):
        lines.append(f"- **[{c.get('severity')}] {c.get('title')}**: {c.get('explanation')}")

    lines.extend(["", f"## 4. Policy Evaluations"])
    for pol in p.get("policy_evaluations", []):
        lines.append(f"- **{pol.get('policy_code')} {pol.get('name')}** -> `{pol.get('result')}`: {pol.get('explanation')}")

    lines.extend(["", "## 5. Integrity Note", verif["limitations_note"] if verif else ""])
    md_content = "\n".join(lines)
    return Response(
        content=md_content,
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="trustchain-report-{record.id[:8]}.md"'},
    )
