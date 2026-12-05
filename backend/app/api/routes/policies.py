from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.config import settings
from app.database.session import get_db
from app.models.feedback import SystemSetting
from app.models.policy import Policy
from app.schemas.decision import PolicyCreateRequest, PolicyResponse, PolicyUpdateRequest
from app.schemas.outcome import SystemSettingsUpdateRequest
from app.services.demo_service import (
    clear_demo_dataset,
    load_demo_dataset,
    run_all_pending_demo_decisions,
)
from app.services.policy_engine import ensure_default_policies

router = APIRouter(tags=["Policies, Settings & Demo"])


@router.get("/policies", response_model=List[PolicyResponse])
def list_policies(db: Session = Depends(get_db)):
    policies = ensure_default_policies(db)
    return [PolicyResponse.model_validate(p) for p in policies]


@router.post("/policies", response_model=PolicyResponse, status_code=status.HTTP_201_CREATED)
def create_policy(payload: PolicyCreateRequest, db: Session = Depends(get_db)):
    existing = db.query(Policy).filter(Policy.policy_code == payload.policy_code).first()
    if existing:
        raise HTTPException(status_code=409, detail=f"Policy code '{payload.policy_code}' already exists.")
    pol = Policy(**payload.model_dump())
    db.add(pol)
    db.commit()
    db.refresh(pol)
    return PolicyResponse.model_validate(pol)


@router.put("/policies/{policy_id}", response_model=PolicyResponse)
def update_policy(policy_id: str, payload: PolicyUpdateRequest, db: Session = Depends(get_db)):
    pol = db.query(Policy).filter(Policy.id == policy_id).first()
    if not pol:
        raise HTTPException(status_code=404, detail="Policy not found.")

    update_data = payload.model_dump(exclude_unset=True)
    for k, v in update_data.items():
        setattr(pol, k, v)
    pol.version += 1
    db.commit()
    db.refresh(pol)
    return PolicyResponse.model_validate(pol)


@router.get("/settings")
def get_system_settings(db: Session = Depends(get_db)):
    conf_row = db.query(SystemSetting).filter(SystemSetting.key == "confidence_thresholds").first()
    cal_row = db.query(SystemSetting).filter(SystemSetting.key == "calibration_config").first()

    conf_val = conf_row.value_json if conf_row else {
        "high": settings.CONFIDENCE_HIGH_THRESHOLD,
        "medium": settings.CONFIDENCE_MEDIUM_THRESHOLD,
    }
    cal_val = cal_row.value_json if cal_row else {
        "min_samples": settings.CALIBRATION_MIN_SAMPLES,
        "auto_review_on_high_conflict": True,
    }
    return {
        "confidence_high_threshold": conf_val.get("high", settings.CONFIDENCE_HIGH_THRESHOLD),
        "confidence_medium_threshold": conf_val.get("medium", settings.CONFIDENCE_MEDIUM_THRESHOLD),
        "calibration_min_samples": cal_val.get("min_samples", settings.CALIBRATION_MIN_SAMPLES),
        "auto_review_on_high_conflict": cal_val.get("auto_review_on_high_conflict", True),
        "demo_mode": settings.DEMO_MODE,
        "llm_enabled": settings.llm_enabled,
        "llm_provider": settings.LLM_PROVIDER,
        "database_dialect": db.bind.dialect.name if db.bind else "sqlite",
    }


@router.put("/settings")
def update_system_settings(payload: SystemSettingsUpdateRequest, db: Session = Depends(get_db)):
    conf_row = db.query(SystemSetting).filter(SystemSetting.key == "confidence_thresholds").first()
    conf_val = dict(conf_row.value_json) if conf_row else {
        "high": settings.CONFIDENCE_HIGH_THRESHOLD,
        "medium": settings.CONFIDENCE_MEDIUM_THRESHOLD,
    }
    if payload.confidence_high_threshold is not None:
        conf_val["high"] = payload.confidence_high_threshold
    if payload.confidence_medium_threshold is not None:
        conf_val["medium"] = payload.confidence_medium_threshold

    if conf_val["medium"] >= conf_val["high"]:
        raise HTTPException(status_code=400, detail="Medium confidence threshold must be strictly lower than High threshold.")

    if conf_row:
        conf_row.value_json = conf_val
    else:
        db.add(SystemSetting(key="confidence_thresholds", value_json=conf_val))

    cal_row = db.query(SystemSetting).filter(SystemSetting.key == "calibration_config").first()
    cal_val = dict(cal_row.value_json) if cal_row else {
        "min_samples": settings.CALIBRATION_MIN_SAMPLES,
        "auto_review_on_high_conflict": True,
    }
    if payload.calibration_min_samples is not None:
        cal_val["min_samples"] = payload.calibration_min_samples
    if payload.auto_review_on_high_conflict is not None:
        cal_val["auto_review_on_high_conflict"] = payload.auto_review_on_high_conflict

    if cal_row:
        cal_row.value_json = cal_val
    else:
        db.add(SystemSetting(key="calibration_config", value_json=cal_val))

    db.commit()
    return get_system_settings(db)


@router.post("/demo/load")
def api_load_demo(run_decisions: bool = True, db: Session = Depends(get_db)):
    return load_demo_dataset(db, run_decisions=run_decisions)


@router.post("/demo/run-all")
def api_run_all_demo(db: Session = Depends(get_db)):
    return run_all_pending_demo_decisions(db)


@router.delete("/demo/clear")
def api_clear_demo(db: Session = Depends(get_db)):
    return clear_demo_dataset(db)
