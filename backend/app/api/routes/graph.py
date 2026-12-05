from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.models.decision import Decision
from app.services.graph_service import build_decision_evidence_graph

router = APIRouter(tags=["Evidence Graph"])


@router.get("/decisions/{decision_id}/graph")
def get_decision_graph(decision_id: str, db: Session = Depends(get_db)):
    dec = db.query(Decision).filter(Decision.id == decision_id).first()
    if not dec:
        raise HTTPException(status_code=404, detail="Decision not found.")
    return build_decision_evidence_graph(db, decision_id)
