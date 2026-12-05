from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


ActualOutcomeType = Literal["SUCCESS", "FAILURE", "PARTIAL_SUCCESS", "PENDING", "UNKNOWN"]
RepaymentStatusType = Literal["PAID_ON_TIME", "PARTIAL", "DELINQUENT", "DEFAULTED", "NOT_APPLICABLE"]


class FeedbackCreateRequest(BaseModel):
    decision_id: str
    actual_outcome: ActualOutcomeType
    outcome_date: Optional[datetime] = None
    observation_period_days: int = Field(default=180, ge=1, le=3650)
    repayment_status: RepaymentStatusType = "PAID_ON_TIME"
    financial_loss: float = Field(default=0.0, ge=0.0)
    feedback_notes: str = ""
    supporting_evidence_ref: Optional[str] = None


class OutcomeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    decision_id: str
    actual_outcome: str
    outcome_date: datetime
    observation_period_days: int
    repayment_status: str
    financial_loss: float
    feedback_notes: str
    supporting_evidence_ref: Optional[str] = None
    prediction_correct: Optional[bool] = None
    eligible_for_learning: bool
    is_demo: bool
    created_at: datetime
    predicted_result: Optional[str] = None
    predicted_confidence: Optional[float] = None
    applicant_name: Optional[str] = None
    application_code: Optional[str] = None


class ErrorAttributionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    decision_id: str
    outcome_id: str
    expected_result: str
    actual_result: str
    error_category: str
    attribution_certainty: str
    severity: str
    supporting_evidence_json: List[Dict[str, Any]]
    likely_root_cause: str
    explanation: str
    recommended_corrective_action: str
    is_demo: bool
    created_at: datetime
    applicant_name: Optional[str] = None
    application_code: Optional[str] = None


class CalibrationVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    version_tag: str
    sample_count: int
    brier_score: Optional[float] = None
    expected_calibration_error: Optional[float] = None
    accuracy: Optional[float] = None
    reliability_bins_json: List[Dict[str, Any]]
    calibration_params_json: Dict[str, Any]
    status: str
    notes: str
    activated_at: datetime


class SystemSettingsUpdateRequest(BaseModel):
    confidence_high_threshold: Optional[float] = Field(default=None, ge=50, le=99)
    confidence_medium_threshold: Optional[float] = Field(default=None, ge=20, le=90)
    calibration_min_samples: Optional[int] = Field(default=None, ge=3, le=100)
    auto_review_on_high_conflict: Optional[bool] = None
