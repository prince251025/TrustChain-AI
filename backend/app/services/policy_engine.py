from __future__ import annotations

from typing import Any, Dict, List, Tuple

from sqlalchemy.orm import Session

from app.models.application import Application
from app.models.conflict import Conflict
from app.models.evidence import EvidenceItem
from app.models.policy import Policy


DEFAULT_POLICIES = [
    {
        "policy_code": "POL-001",
        "name": "Minimum Credit Score Threshold",
        "description": "Applicant credit score (authoritative bureau value if present) must meet minimum configured threshold.",
        "rule_type": "MIN_CREDIT_SCORE",
        "condition_text": "credit_score >= 650",
        "threshold_config_json": {"min_credit_score": 650},
        "severity": "MANDATORY",
        "is_active": True,
    },
    {
        "policy_code": "POL-002",
        "name": "Maximum Debt-to-Income Ratio",
        "description": "Estimated monthly debt obligations including proposed EMI must not exceed configured percentage of monthly income.",
        "rule_type": "MAX_DEBT_TO_INCOME",
        "condition_text": "estimated_dti_ratio <= 0.55",
        "threshold_config_json": {"max_dti_ratio": 0.55, "assumed_tenure_months": 36},
        "severity": "MANDATORY",
        "is_active": True,
    },
    {
        "policy_code": "POL-003",
        "name": "Required Documentary Evidence Coverage",
        "description": "Critical evidence categories (FINANCIAL, CREDIT, IDENTITY, EMPLOYMENT) must be present before automatic approval.",
        "rule_type": "REQUIRED_DOCS",
        "condition_text": "required_categories present",
        "threshold_config_json": {"required_categories": ["FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"]},
        "severity": "MANDATORY",
        "is_active": True,
    },
    {
        "policy_code": "POL-004",
        "name": "High-Severity Conflict Escalation",
        "description": "Any unresolved HIGH or CRITICAL conflict blocks automatic approval and mandates human review.",
        "rule_type": "HIGH_CONFLICT_REVIEW",
        "condition_text": "unresolved_high_or_critical_conflicts == 0",
        "threshold_config_json": {"blocking_severities": ["HIGH", "CRITICAL"]},
        "severity": "MANDATORY",
        "is_active": True,
    },
    {
        "policy_code": "POL-005",
        "name": "Income Consistency Tolerance",
        "description": "Cross-source monthly income discrepancy must remain within acceptable tolerance.",
        "rule_type": "INCOME_CONSISTENCY",
        "condition_text": "income_variance_pct <= 5.0",
        "threshold_config_json": {"max_variance_pct": 5.0},
        "severity": "WARNING",
        "is_active": True,
    },
    {
        "policy_code": "POL-006",
        "name": "Minimum Employment Tenure",
        "description": "Applicant should demonstrate stable employment duration.",
        "rule_type": "EMPLOYMENT_MIN_MONTHS",
        "condition_text": "employment_duration_months >= 6",
        "threshold_config_json": {"min_months": 6},
        "severity": "WARNING",
        "is_active": True,
    },
    {
        "policy_code": "POL-007",
        "name": "No Prior Loan Default",
        "description": "Confirmed previous loan default requires rejection or mandatory manual credit committee review.",
        "rule_type": "NO_DEFAULT_HISTORY",
        "condition_text": "repayment_status != DEFAULTED",
        "threshold_config_json": {"blocked_statuses": ["DEFAULTED"]},
        "severity": "MANDATORY",
        "is_active": True,
    },
]


def ensure_default_policies(db: Session) -> List[Policy]:
    existing = db.query(Policy).order_by(Policy.policy_code.asc()).all()
    if existing:
        return existing

    created: List[Policy] = []
    for pdata in DEFAULT_POLICIES:
        policy = Policy(**pdata)
        db.add(policy)
        created.append(policy)
    db.commit()
    for p in created:
        db.refresh(p)
    return created


def _authoritative_fact(evidence_items: List[EvidenceItem], key: str, fallback: Any) -> Any:
    """Prefer higher-reliability documentary observed facts over self-reported form claims."""
    candidates: List[Tuple[float, Any]] = []
    for ev in evidence_items:
        if ev.source_type == "APPLICANT_FORM":
            continue
        for fact in ev.extracted_facts_json or []:
            if fact.get("key") == key and fact.get("value") is not None:
                candidates.append((ev.reliability_score, fact.get("value")))
    if candidates:
        candidates.sort(key=lambda x: x[0], reverse=True)
        return candidates[0][1]
    return fallback


def evaluate_policies(
    db: Session,
    application: Application,
    evidence_items: List[EvidenceItem],
    conflicts: List[Conflict],
    missing_info: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], str]:
    """
    Evaluate all active policies against the application, observed evidence, and conflicts.
    Returns (policy_evaluations, policy_version_snapshot).
    """
    policies = ensure_default_policies(db)
    active_policies = [p for p in policies if p.is_active]

    auth_credit = int(float(_authoritative_fact(evidence_items, "credit_score", application.credit_score)))
    auth_income = float(_authoritative_fact(evidence_items, "monthly_income", application.monthly_income))
    auth_debt = float(_authoritative_fact(evidence_items, "existing_debt", application.existing_debt))
    auth_repay = str(_authoritative_fact(evidence_items, "repayment_status", application.previous_repayment_status)).upper()

    present_doc_cats = {e.category for e in evidence_items if e.source_type != "APPLICANT_FORM"}
    unresolved_conflicts = [c for c in conflicts if c.resolution_status in {"UNRESOLVED", "UNDER_REVIEW"}]

    evaluations: List[Dict[str, Any]] = []

    for pol in active_policies:
        cfg = pol.threshold_config_json or {}
        outcome = "NOT_EVALUATED"
        explanation = "No matching rule evaluator."

        if pol.rule_type == "MIN_CREDIT_SCORE":
            min_score = int(cfg.get("min_credit_score", 650))
            if auth_credit >= min_score:
                outcome = "PASS"
                explanation = f"Evaluated credit score {auth_credit} meets minimum threshold {min_score}."
            else:
                outcome = "FAIL"
                explanation = f"Evaluated credit score {auth_credit} is below required minimum {min_score}."

        elif pol.rule_type == "MAX_DEBT_TO_INCOME":
            max_dti = float(cfg.get("max_dti_ratio", 0.55))
            tenure = int(cfg.get("assumed_tenure_months", 36))
            if auth_income <= 0:
                outcome = "FAIL"
                explanation = "Monthly income is ₹0 or missing; debt-to-income ratio cannot be supported."
            else:
                # Approximate monthly debt obligation: existing debt amortized over 24m + proposed loan over tenure
                est_monthly_debt = (auth_debt / 24.0) + (application.requested_amount / max(1, tenure))
                dti = round(est_monthly_debt / auth_income, 3)
                if dti <= max_dti:
                    outcome = "PASS"
                    explanation = f"Estimated DTI ratio {dti:.2f} (₹{est_monthly_debt:,.0f}/₹{auth_income:,.0f}) is within limit {max_dti:.2f}."
                else:
                    outcome = "FAIL" if pol.severity == "MANDATORY" else "WARNING"
                    explanation = f"Estimated DTI ratio {dti:.2f} exceeds configured limit {max_dti:.2f}."

        elif pol.rule_type == "REQUIRED_DOCS":
            req_cats = cfg.get("required_categories", ["FINANCIAL", "CREDIT", "IDENTITY", "EMPLOYMENT"])
            missing_cats = [c for c in req_cats if c not in present_doc_cats]
            if not missing_cats:
                outcome = "PASS"
                explanation = f"All required documentary categories present ({', '.join(req_cats)})."
            else:
                outcome = "FAIL"
                explanation = f"Missing required evidence categories: {', '.join(missing_cats)}."

        elif pol.rule_type == "HIGH_CONFLICT_REVIEW":
            blocking = set(cfg.get("blocking_severities", ["HIGH", "CRITICAL"]))
            hits = [c for c in unresolved_conflicts if c.severity in blocking]
            if not hits:
                outcome = "PASS"
                explanation = "No unresolved HIGH or CRITICAL conflicts detected."
            else:
                outcome = "FAIL"
                explanation = f"Detected {len(hits)} unresolved {', '.join(sorted({c.severity for c in hits}))} conflict(s) requiring review."

        elif pol.rule_type == "INCOME_CONSISTENCY":
            max_var = float(cfg.get("max_variance_pct", 5.0))
            income_conflicts = [
                c for c in conflicts
                if c.conflict_category == "NUMERICAL_DISCREPANCY"
                and (c.details_json or {}).get("field") == "monthly_income"
            ]
            if not income_conflicts:
                outcome = "PASS"
                explanation = "No cross-source monthly income discrepancies detected."
            else:
                var = max(float((c.details_json or {}).get("variance_pct", 0.0)) for c in income_conflicts)
                if var <= max_var:
                    outcome = "PASS"
                    explanation = f"Income variance {var}% is within configured tolerance of {max_var}%."
                else:
                    outcome = "FAIL" if pol.severity == "MANDATORY" else "WARNING"
                    explanation = f"Income variance {var}% exceeds tolerance of {max_var}%."

        elif pol.rule_type == "EMPLOYMENT_MIN_MONTHS":
            min_months = int(cfg.get("min_months", 6))
            if application.employment_type == "UNEMPLOYED":
                outcome = "FAIL"
                explanation = "Applicant status is UNEMPLOYED."
            elif application.employment_duration_months >= min_months:
                outcome = "PASS"
                explanation = f"Employment duration ({application.employment_duration_months} months) meets minimum ({min_months} months)."
            else:
                outcome = "WARNING" if pol.severity == "WARNING" else "FAIL"
                explanation = f"Employment duration ({application.employment_duration_months} months) is below preferred {min_months} months."

        elif pol.rule_type == "NO_DEFAULT_HISTORY":
            blocked = set(cfg.get("blocked_statuses", ["DEFAULTED"]))
            if auth_repay in blocked:
                outcome = "FAIL"
                explanation = f"Prior repayment status is '{auth_repay}', which violates no-default policy."
            elif auth_repay == "LATE":
                outcome = "WARNING"
                explanation = "Prior repayment status shows LATE payments; requires risk scrutiny."
            else:
                outcome = "PASS"
                explanation = f"Repayment history status '{auth_repay}' satisfies policy."

        evaluations.append(
            {
                "policy_id": pol.id,
                "policy_code": pol.policy_code,
                "name": pol.name,
                "description": pol.description,
                "condition": pol.condition_text,
                "severity": pol.severity,
                "status": "ACTIVE",
                "result": outcome,
                "explanation": explanation,
                "version": pol.version,
            }
        )

    version_snapshot = "+".join(f"{p.policy_code}:v{p.version}" for p in active_policies) or "v1"
    return evaluations, version_snapshot
