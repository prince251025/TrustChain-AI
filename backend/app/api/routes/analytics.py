from __future__ import annotations

from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.services.analytics_service import get_overview_analytics, get_performance_analytics

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview")
def analytics_overview(db: Session = Depends(get_db)):
    return get_overview_analytics(db)


@router.get("/performance")
def analytics_performance(
    decision_type: Optional[str] = None,
    min_confidence: Optional[float] = Query(default=None, ge=0, le=100),
    max_confidence: Optional[float] = Query(default=None, ge=0, le=100),
    outcome: Optional[str] = None,
    conflict_severity: Optional[str] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
    db: Session = Depends(get_db),
):
    return get_performance_analytics(
        db=db,
        decision_type=decision_type,
        min_confidence=min_confidence,
        max_confidence=max_confidence,
        outcome_filter=outcome,
        conflict_severity=conflict_severity,
        date_from=date_from,
        date_to=date_to,
    )
