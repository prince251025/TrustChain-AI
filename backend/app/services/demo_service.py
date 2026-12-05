from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.core.security import compute_sha256_text
from app.models.application import Application
from app.models.conflict import Conflict
from app.models.decision import Decision
from app.models.evidence import EvidenceItem
from app.models.feedback import CalibrationVersion, ErrorAttribution, FeedbackEvent
from app.models.outcome import Outcome
from app.services.decision_engine import run_decision_pipeline
from app.services.evidence_service import ensure_applicant_form_evidence
from app.services.feedback_service import submit_outcome_feedback
from app.services.policy_engine import ensure_default_policies
from app.services.provenance_service import calculate_evidence_reliability


def _now_minus(days: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(days=days)


DEMO_SCENARIOS: List[Dict[str, Any]] = [
    {
        "scenario": "1_strong_consistent",
        "application": {
            "application_code": "DEMO-2026-001",
            "applicant_name": "Ananya Iyer",
            "requested_amount": 450000.0,
            "monthly_income": 85000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 42,
            "credit_score": 805,
            "existing_debt": 50000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Verified Payroll Slip (TechNova)", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.95, 18, [
                {"key": "monthly_income", "value": 85000.0, "unit": "INR", "raw_text": "Net Salary: ₹85,000", "fact_type": "OBSERVED", "confidence": 0.95},
                {"key": "employer_name", "value": "TechNova Solutions Pvt Ltd", "unit": None, "raw_text": "Employer: TechNova Solutions", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("FINANCIAL", "HDFC Bank Statement CSV", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.96, 12, [
                {"key": "monthly_income", "value": 85000.0, "unit": "INR", "raw_text": "Salary credit ₹85,000", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("CREDIT", "CIBIL Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.97, 10, [
                {"key": "credit_score", "value": 805, "unit": "POINTS", "raw_text": "CIBIL Score: 805", "fact_type": "OBSERVED", "confidence": 0.97},
                {"key": "existing_debt", "value": 50000.0, "unit": "INR", "raw_text": "Active Auto Loan: ₹50,000", "fact_type": "OBSERVED", "confidence": 0.96},
                {"key": "repayment_status", "value": "SUCCESSFUL", "unit": None, "raw_text": "0 DPD across 24 months", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("IDENTITY", "National ID & PAN Verification", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 25, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "KYC match confirmed", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("EMPLOYMENT", "HR Employment Letter", "PDF_DOCUMENT", "VALIDATED", 0.91, 20, [
                {"key": "employment_duration_months", "value": 42, "unit": "MONTHS", "raw_text": "Tenure: 42 months", "fact_type": "OBSERVED", "confidence": 0.91},
            ]),
        ],
        "outcome": ("SUCCESS", "PAID_ON_TIME", 0.0, "Loan repaid smoothly over 6-month observation window."),
    },
    {
        "scenario": "2_conflicting_salary_rahul",
        "application": {
            "application_code": "DEMO-2026-002",
            "applicant_name": "Rahul Sharma",
            "requested_amount": 500000.0,
            "monthly_income": 50000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 28,
            "credit_score": 780,
            "existing_debt": 100000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Salary Slip PDF (March)", "PDF_DOCUMENT", "PARSED", 0.90, 15, [
                {"key": "monthly_income", "value": 50000.0, "unit": "INR", "raw_text": "Monthly Salary: ₹50,000", "fact_type": "OBSERVED", "confidence": 0.90},
            ]),
            ("FINANCIAL", "Bank Statement CSV (Salary Credits)", "CSV_STATEMENT", "VALIDATED", 0.94, 10, [
                {"key": "monthly_income", "value": 48000.0, "unit": "INR", "raw_text": "NEFT Salary Credit: ₹48,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("CREDIT", "Experian Credit Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 14, [
                {"key": "credit_score", "value": 780, "unit": "POINTS", "raw_text": "Credit Score: 780", "fact_type": "OBSERVED", "confidence": 0.95},
                {"key": "existing_debt", "value": 100000.0, "unit": "INR", "raw_text": "Existing Loan: ₹1,00,000", "fact_type": "OBSERVED", "confidence": 0.94},
                {"key": "repayment_status", "value": "SUCCESSFUL", "unit": None, "raw_text": "Repayment: Successful", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("IDENTITY", "Government ID Extract", "JSON_REPORT", "VALIDATED", 0.92, 30, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Identity matched", "fact_type": "OBSERVED", "confidence": 0.92},
            ]),
            ("EMPLOYMENT", "Employer Verification Note", "TXT_NOTE", "PARSED", 0.85, 22, [
                {"key": "employment_duration_months", "value": 28, "unit": "MONTHS", "raw_text": "Tenure: 28 months", "fact_type": "OBSERVED", "confidence": 0.85},
            ]),
        ],
        "outcome": None,
    },
    {
        "scenario": "3_missing_critical_docs",
        "application": {
            "application_code": "DEMO-2026-003",
            "applicant_name": "Vikram Desai",
            "requested_amount": 350000.0,
            "monthly_income": 65000.0,
            "employment_type": "SELF_EMPLOYED",
            "employment_duration_months": 30,
            "credit_score": 745,
            "existing_debt": 40000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("IDENTITY", "Passport Scan Metadata", "PDF_DOCUMENT", "PARSED", 0.88, 25, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Identity document parsed", "fact_type": "OBSERVED", "confidence": 0.88},
            ]),
        ],
        "outcome": None,
    },
    {
        "scenario": "4_suspicious_source_post_default",
        "application": {
            "application_code": "DEMO-2026-004",
            "applicant_name": "Karan Malhotra",
            "requested_amount": 600000.0,
            "monthly_income": 95000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 36,
            "credit_score": 770,
            "existing_debt": 80000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Unverified PDF Income Letter", "TXT_NOTE", "UPLOADED", 0.55, 14, [
                {"key": "monthly_income", "value": 95000.0, "unit": "INR", "raw_text": "Stated income ₹95,000", "fact_type": "UNVERIFIED_CLAIM", "confidence": 0.55},
            ]),
            ("CREDIT", "Credit Summary JSON", "JSON_REPORT", "PARSED", 0.90, 12, [
                {"key": "credit_score", "value": 770, "unit": "POINTS", "raw_text": "Score 770", "fact_type": "OBSERVED", "confidence": 0.90},
                {"key": "existing_debt", "value": 80000.0, "unit": "INR", "raw_text": "Debt ₹80,000", "fact_type": "OBSERVED", "confidence": 0.90},
            ]),
            ("IDENTITY", "Voter ID Record", "JSON_REPORT", "VALIDATED", 0.89, 20, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "ID valid", "fact_type": "OBSERVED", "confidence": 0.89},
            ]),
            ("EMPLOYMENT", "Offer Letter Copy", "PDF_DOCUMENT", "PARSED", 0.72, 18, [
                {"key": "employment_duration_months", "value": 36, "unit": "MONTHS", "raw_text": "36 months", "fact_type": "OBSERVED", "confidence": 0.72},
            ]),
        ],
        "outcome": ("FAILURE", "DEFAULTED", 420000.0, "Post-disbursement audit revealed inaccurate source income letter and unverified cashflow."),
    },
    {
        "scenario": "5_low_credit_score_reject",
        "application": {
            "application_code": "DEMO-2026-005",
            "applicant_name": "Meera Nair",
            "requested_amount": 300000.0,
            "monthly_income": 45000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 24,
            "credit_score": 560,
            "existing_debt": 150000.0,
            "previous_repayment_status": "LATE",
        },
        "evidence": [
            ("FINANCIAL", "Bank Payroll Statement", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.94, 10, [
                {"key": "monthly_income", "value": 45000.0, "unit": "INR", "raw_text": "Salary credit ₹45,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("CREDIT", "CIBIL Credit Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 8, [
                {"key": "credit_score", "value": 560, "unit": "POINTS", "raw_text": "Score 560", "fact_type": "OBSERVED", "confidence": 0.96},
                {"key": "existing_debt", "value": 150000.0, "unit": "INR", "raw_text": "Existing debt ₹1,50,000", "fact_type": "OBSERVED", "confidence": 0.95},
                {"key": "repayment_status", "value": "LATE", "unit": None, "raw_text": "30+ DPD twice in 12m", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("IDENTITY", "Aadhaar KYC Token", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 16, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "KYC verified", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("EMPLOYMENT", "HR Confirmation", "PDF_DOCUMENT", "VALIDATED", 0.90, 14, [
                {"key": "employment_duration_months", "value": 24, "unit": "MONTHS", "raw_text": "24 months", "fact_type": "OBSERVED", "confidence": 0.90},
            ]),
        ],
        "outcome": ("FAILURE", "DELINQUENT", 0.0, "External bureau monitoring showed subsequent delinquency on existing credit lines."),
    },
    {
        "scenario": "6_high_evidence_dti_policy_fail",
        "application": {
            "application_code": "DEMO-2026-006",
            "applicant_name": "Arjun Verma",
            "requested_amount": 1800000.0,
            "monthly_income": 55000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 60,
            "credit_score": 790,
            "existing_debt": 350000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Audited Payroll Slip", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.96, 9, [
                {"key": "monthly_income", "value": 55000.0, "unit": "INR", "raw_text": "Net salary ₹55,000", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("CREDIT", "Bureau Trade-Line Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.97, 7, [
                {"key": "credit_score", "value": 790, "unit": "POINTS", "raw_text": "Score 790", "fact_type": "OBSERVED", "confidence": 0.97},
                {"key": "existing_debt", "value": 350000.0, "unit": "INR", "raw_text": "Existing debt ₹3,50,000", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("IDENTITY", "National KYC Record", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 11, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "KYC verified", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("EMPLOYMENT", "Employer Tenure Certificate", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.94, 11, [
                {"key": "employment_duration_months", "value": 60, "unit": "MONTHS", "raw_text": "5 years", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
        ],
        "outcome": ("FAILURE", "DELINQUENT", 0.0, "High debt-to-income burden confirmed overstressed."),
    },
    {
        "scenario": "7_outdated_employment_doc",
        "application": {
            "application_code": "DEMO-2026-007",
            "applicant_name": "Priya Kulkarni",
            "requested_amount": 400000.0,
            "monthly_income": 72000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 18,
            "credit_score": 760,
            "existing_debt": 60000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Recent Bank Statement", "CSV_STATEMENT", "VALIDATED", 0.93, 10, [
                {"key": "monthly_income", "value": 72000.0, "unit": "INR", "raw_text": "Salary credit ₹72,000", "fact_type": "OBSERVED", "confidence": 0.93},
            ]),
            ("CREDIT", "Credit Report", "JSON_REPORT", "VALIDATED", 0.94, 15, [
                {"key": "credit_score", "value": 760, "unit": "POINTS", "raw_text": "Score 760", "fact_type": "OBSERVED", "confidence": 0.94},
                {"key": "existing_debt", "value": 60000.0, "unit": "INR", "raw_text": "Debt ₹60,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("IDENTITY", "PAN Card Verification", "JSON_REPORT", "VALIDATED", 0.93, 22, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Verified", "fact_type": "OBSERVED", "confidence": 0.93},
            ]),
            ("EMPLOYMENT", "2024 Employment Letter (Outdated)", "PDF_DOCUMENT", "PARSED", 0.87, 420, [
                {"key": "employment_duration_months", "value": 18, "unit": "MONTHS", "raw_text": "Dated 420 days ago", "fact_type": "OBSERVED", "confidence": 0.87},
            ]),
        ],
        "outcome": None,
    },
    {
        "scenario": "8_contradictory_existing_loan",
        "application": {
            "application_code": "DEMO-2026-008",
            "applicant_name": "Siddharth Rao",
            "requested_amount": 550000.0,
            "monthly_income": 78000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 32,
            "credit_score": 735,
            "existing_debt": 0.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Salary Statement", "CSV_STATEMENT", "VALIDATED", 0.92, 12, [
                {"key": "monthly_income", "value": 78000.0, "unit": "INR", "raw_text": "Salary ₹78,000", "fact_type": "OBSERVED", "confidence": 0.92},
            ]),
            ("CREDIT", "Credit Bureau Active Trade-Line", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 9, [
                {"key": "credit_score", "value": 735, "unit": "POINTS", "raw_text": "Score 735", "fact_type": "OBSERVED", "confidence": 0.96},
                {"key": "existing_debt", "value": 240000.0, "unit": "INR", "raw_text": "Active Personal Loan ₹2,40,000", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("IDENTITY", "Driving License KYC", "JSON_REPORT", "VALIDATED", 0.91, 20, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "KYC match", "fact_type": "OBSERVED", "confidence": 0.91},
            ]),
            ("EMPLOYMENT", "HR Letter", "PDF_DOCUMENT", "VALIDATED", 0.90, 14, [
                {"key": "employment_duration_months", "value": 32, "unit": "MONTHS", "raw_text": "32 months", "fact_type": "OBSERVED", "confidence": 0.90},
            ]),
        ],
        "outcome": None,
    },
    {
        "scenario": "9_multi_source_approve_historical",
        "application": {
            "application_code": "DEMO-2026-009",
            "applicant_name": "Neha Kapoor",
            "requested_amount": 320000.0,
            "monthly_income": 92000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 54,
            "credit_score": 815,
            "existing_debt": 30000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Employer Payroll PDF", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.95, 10, [
                {"key": "monthly_income", "value": 92000.0, "unit": "INR", "raw_text": "Salary ₹92,000", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("FINANCIAL", "ICICI Bank Statement", "XLSX_LEDGER", "INDEPENDENTLY_VERIFIED", 0.95, 8, [
                {"key": "monthly_income", "value": 92000.0, "unit": "INR", "raw_text": "Credit ₹92,000", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("CREDIT", "CIBIL Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.98, 7, [
                {"key": "credit_score", "value": 815, "unit": "POINTS", "raw_text": "Score 815", "fact_type": "OBSERVED", "confidence": 0.98},
                {"key": "existing_debt", "value": 30000.0, "unit": "INR", "raw_text": "Debt ₹30,000", "fact_type": "OBSERVED", "confidence": 0.97},
                {"key": "repayment_status", "value": "SUCCESSFUL", "unit": None, "raw_text": "100% on-time", "fact_type": "OBSERVED", "confidence": 0.97},
            ]),
            ("IDENTITY", "Passport KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 15, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Matched", "fact_type": "OBSERVED", "confidence": 0.96},
            ]),
            ("EMPLOYMENT", "Employment Certificate", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.93, 12, [
                {"key": "employment_duration_months", "value": 54, "unit": "MONTHS", "raw_text": "54 months", "fact_type": "OBSERVED", "confidence": 0.93},
            ]),
        ],
        "outcome": ("SUCCESS", "PAID_ON_TIME", 0.0, "Full early repayment completed with zero delinquencies."),
    },
    {
        "scenario": "10_approved_unexpected_layoff_attribution",
        "application": {
            "application_code": "DEMO-2026-010",
            "applicant_name": "Rohan Chatterjee",
            "requested_amount": 480000.0,
            "monthly_income": 80000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 38,
            "credit_score": 785,
            "existing_debt": 40000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Payroll Slip", "PDF_DOCUMENT", "INDEPENDENTLY_VERIFIED", 0.94, 12, [
                {"key": "monthly_income", "value": 80000.0, "unit": "INR", "raw_text": "Salary ₹80,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("CREDIT", "Credit Bureau Report", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.96, 10, [
                {"key": "credit_score", "value": 785, "unit": "POINTS", "raw_text": "Score 785", "fact_type": "OBSERVED", "confidence": 0.96},
                {"key": "existing_debt", "value": 40000.0, "unit": "INR", "raw_text": "Debt ₹40,000", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("IDENTITY", "National ID KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 14, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Verified", "fact_type": "OBSERVED", "confidence": 0.95},
            ]),
            ("EMPLOYMENT", "HR Verification", "PDF_DOCUMENT", "VALIDATED", 0.91, 18, [
                {"key": "employment_duration_months", "value": 38, "unit": "MONTHS", "raw_text": "38 months", "fact_type": "OBSERVED", "confidence": 0.91},
            ]),
        ],
        "outcome": ("FAILURE", "DEFAULTED", 190000.0, "Borrower experienced unexpected industry layoff 4 months after loan origination."),
    },
    {
        "scenario": "11_consistent_good_historical",
        "application": {
            "application_code": "DEMO-2026-011",
            "applicant_name": "Divya Menon",
            "requested_amount": 250000.0,
            "monthly_income": 68000.0,
            "employment_type": "SALARIED",
            "employment_duration_months": 30,
            "credit_score": 765,
            "existing_debt": 20000.0,
            "previous_repayment_status": "SUCCESSFUL",
        },
        "evidence": [
            ("FINANCIAL", "Bank Statement", "CSV_STATEMENT", "INDEPENDENTLY_VERIFIED", 0.94, 9, [
                {"key": "monthly_income", "value": 68000.0, "unit": "INR", "raw_text": "Salary ₹68,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("CREDIT", "CIBIL Summary", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.95, 8, [
                {"key": "credit_score", "value": 765, "unit": "POINTS", "raw_text": "Score 765", "fact_type": "OBSERVED", "confidence": 0.95},
                {"key": "existing_debt", "value": 20000.0, "unit": "INR", "raw_text": "Debt ₹20,000", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("IDENTITY", "PAN KYC", "JSON_REPORT", "INDEPENDENTLY_VERIFIED", 0.94, 15, [
                {"key": "identity_verified", "value": True, "unit": None, "raw_text": "Matched", "fact_type": "OBSERVED", "confidence": 0.94},
            ]),
            ("EMPLOYMENT", "Employment Letter", "PDF_DOCUMENT", "VALIDATED", 0.90, 14, [
                {"key": "employment_duration_months", "value": 30, "unit": "MONTHS", "raw_text": "30 months", "fact_type": "OBSERVED", "confidence": 0.90},
            ]),
        ],
        "outcome": ("SUCCESS", "PAID_ON_TIME", 0.0, "All scheduled EMIs paid on time."),
    },
]


def load_demo_dataset(db: Session, run_decisions: bool = True) -> Dict[str, Any]:
    ensure_default_policies(db)
    created_apps = 0
    decisions_generated = 0
    outcomes_recorded = 0

    for item in DEMO_SCENARIOS:
        app_data = item["application"]
        existing = db.query(Application).filter(Application.application_code == app_data["application_code"]).first()
        if existing:
            continue

        app_obj = Application(
            **app_data,
            application_date=_now_minus(3),
            status="DRAFT",
            is_demo=True,
            demo_scenario=item["scenario"],
        )
        db.add(app_obj)
        db.flush()
        ensure_applicant_form_evidence(db, app_obj)

        for cat, src_name, src_type, verif_status, ext_conf, age_days, facts in item["evidence"]:
            doc_dt = _now_minus(age_days)
            rel_score, breakdown = calculate_evidence_reliability(
                source_type=src_type,
                verification_status=verif_status,
                extraction_confidence=ext_conf,
                extracted_facts=facts,
                document_date=doc_dt,
            )
            fake_hash = compute_sha256_text(f"{app_data['application_code']}:{src_name}:{facts}")
            ev = EvidenceItem(
                application_id=app_obj.id,
                category=cat,
                source_name=src_name,
                source_type=src_type,
                file_name=f"{src_name.lower().replace(' ', '_')}.json",
                file_size=2048,
                file_hash_sha256=fake_hash,
                mime_type="application/json",
                verification_status=verif_status,
                fact_type="UNVERIFIED_CLAIM" if verif_status == "UPLOADED" else "OBSERVED",
                reliability_score=rel_score,
                extraction_confidence=ext_conf,
                reliability_breakdown_json=breakdown,
                extracted_facts_json=facts,
                original_value_summary="; ".join(f.get("raw_text", "") for f in facts),
                normalized_value_summary="; ".join(f"{f['key']}={f['value']}" for f in facts),
                document_date=doc_dt,
                upload_timestamp=_now_minus(2),
                metadata_json={"demo_scenario": item["scenario"], "parse_status": "PARSED"},
                is_demo=True,
            )
            db.add(ev)
        db.commit()
        created_apps += 1

        if run_decisions:
            decision = run_decision_pipeline(db, app_obj)
            decisions_generated += 1
            if item["outcome"]:
                act_out, rep_status, loss, notes = item["outcome"]
                submit_outcome_feedback(
                    db=db,
                    decision=decision,
                    actual_outcome=act_out,
                    outcome_date=_now_minus(0),
                    observation_period_days=180,
                    repayment_status=rep_status,
                    financial_loss=loss,
                    feedback_notes=notes,
                    supporting_evidence_ref=f"demo-outcome-ledger-{app_obj.application_code}",
                    is_demo=True,
                )
                outcomes_recorded += 1

    return {
        "applications_created": created_apps,
        "decisions_generated": decisions_generated,
        "outcomes_recorded": outcomes_recorded,
        "message": f"Loaded {created_apps} demo scenarios ({decisions_generated} decisions, {outcomes_recorded} historical outcomes).",
    }


def run_all_pending_demo_decisions(db: Session) -> Dict[str, Any]:
    demo_apps = db.query(Application).filter(Application.is_demo.is_(True), Application.status != "DECIDED").all()
    count = 0
    for app_obj in demo_apps:
        run_decision_pipeline(db, app_obj)
        count += 1
    return {"decisions_generated": count, "message": f"Evaluated {count} pending demo applications."}


def clear_demo_dataset(db: Session) -> Dict[str, Any]:
    """Safely delete ONLY records marked is_demo=True without touching user-created records."""
    demo_apps = db.query(Application).filter(Application.is_demo.is_(True)).all()
    demo_app_ids = [a.id for a in demo_apps]
    if not demo_app_ids:
        return {"deleted_applications": 0, "message": "No demo data present to clear."}

    demo_decisions = db.query(Decision).filter(Decision.application_id.in_(demo_app_ids)).all()
    demo_decision_ids = [d.id for d in demo_decisions]

    if demo_decision_ids:
        db.query(ErrorAttribution).filter(ErrorAttribution.decision_id.in_(demo_decision_ids)).delete(synchronize_session=False)
        db.query(FeedbackEvent).filter(FeedbackEvent.decision_id.in_(demo_decision_ids)).delete(synchronize_session=False)
        db.query(Outcome).filter(Outcome.decision_id.in_(demo_decision_ids)).delete(synchronize_session=False)
        db.query(Conflict).filter(Conflict.decision_id.in_(demo_decision_ids)).delete(synchronize_session=False)

    # Note: audit records for demo apps also removed when clearing demo sandbox, then real calibration recomputed if needed
    from app.models.audit import AuditRecord
    db.query(AuditRecord).filter(AuditRecord.application_id.in_(demo_app_ids)).delete(synchronize_session=False)
    db.query(Decision).filter(Decision.application_id.in_(demo_app_ids)).delete(synchronize_session=False)
    db.query(Conflict).filter(Conflict.application_id.in_(demo_app_ids)).delete(synchronize_session=False)
    db.query(EvidenceItem).filter(EvidenceItem.application_id.in_(demo_app_ids)).delete(synchronize_session=False)
    deleted = db.query(Application).filter(Application.id.in_(demo_app_ids)).delete(synchronize_session=False)

    # If no matured outcomes remain, reset demo-only calibration versions
    remaining_outcomes = db.query(Outcome).count()
    if remaining_outcomes == 0:
        db.query(CalibrationVersion).delete(synchronize_session=False)

    db.commit()
    return {"deleted_applications": deleted, "message": f"Cleared {deleted} demo application(s); user records untouched."}
