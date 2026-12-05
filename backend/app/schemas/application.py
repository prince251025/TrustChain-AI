from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


EmploymentType = Literal["SALARIED", "SELF_EMPLOYED", "BUSINESS", "FREELANCE", "UNEMPLOYED"]
RepaymentStatus = Literal["SUCCESSFUL", "NONE", "LATE", "DEFAULTED"]


class ApplicationCreate(BaseModel):
    application_code: Optional[str] = Field(default=None, max_length=64)
    applicant_name: str = Field(..., min_length=2, max_length=160)
    requested_amount: float = Field(..., gt=0, le=100_000_000)
    monthly_income: float = Field(..., ge=0, le=50_000_000)
    employment_type: EmploymentType
    employment_duration_months: int = Field(..., ge=0, le=720)
    credit_score: int = Field(..., ge=300, le=900)
    existing_debt: float = Field(default=0.0, ge=0, le=100_000_000)
    previous_repayment_status: RepaymentStatus = "NONE"
    application_date: Optional[datetime] = None


class ApplicationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    application_code: str
    applicant_name: str
    requested_amount: float
    monthly_income: float
    employment_type: str
    employment_duration_months: int
    credit_score: int
    existing_debt: float
    previous_repayment_status: str
    application_date: datetime
    status: str
    is_demo: bool
    demo_scenario: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    evidence_count: int = 0
    latest_decision_id: Optional[str] = None
    latest_decision_result: Optional[str] = None
