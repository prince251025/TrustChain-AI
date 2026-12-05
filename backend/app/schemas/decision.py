from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class AnalyzeDecisionRequest(BaseModel):
    application_id: str


class PolicyCreateRequest(BaseModel):
    policy_code: str = Field(..., min_length=3, max_length=32)
    name: str = Field(..., min_length=3, max_length=160)
    description: str = Field(..., min_length=5)
    rule_type: str
    condition_text: str
    threshold_config_json: Dict[str, Any] = Field(default_factory=dict)
    severity: Literal["MANDATORY", "WARNING"] = "MANDATORY"
    is_active: bool = True


class PolicyUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    condition_text: Optional[str] = None
    threshold_config_json: Optional[Dict[str, Any]] = None
    severity: Optional[Literal["MANDATORY", "WARNING"]] = None
    is_active: Optional[bool] = None


class PolicyResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    policy_code: str
    name: str
    description: str
    rule_type: str
    condition_text: str
    threshold_config_json: Dict[str, Any]
    severity: str
    is_active: bool
    version: int
    updated_at: datetime


class DecisionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_id: str
    applicant_name: Optional[str] = None
    application_code: Optional[str] = None
    requested_amount: Optional[float] = None
    result: str
    confidence_score: float
    confidence_level: str
    calibration_status: str
    calibrated_confidence: Optional[float] = None
    confidence_breakdown_json: Dict[str, Any]
    reasoning_factors_json: List[Dict[str, Any]]
    missing_information_json: List[Dict[str, Any]]
    policy_evaluations_json: List[Dict[str, Any]]
    risk_indicators_json: List[Dict[str, Any]]
    recommended_actions_json: List[str]
    uncertainty_json: List[str]
    explanation: str
    llm_enhanced: bool
    model_version: str
    policy_version_snapshot: str
    calibration_version_id: Optional[str] = None
    is_demo: bool
    created_at: datetime
    conflicts_count: int = 0
    evidence_count: int = 0
    latest_outcome: Optional[str] = None
