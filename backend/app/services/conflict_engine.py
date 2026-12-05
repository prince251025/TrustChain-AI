from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Tuple

from app.models.application import Application
from app.models.conflict import Conflict
from app.models.evidence import EvidenceItem


REQUIRED_EVIDENCE_CATEGORIES = ["FINANCIAL", "IDENTITY", "EMPLOYMENT", "CREDIT"]


def detect_missing_information(
    application: Application, evidence_items: List[EvidenceItem]
) -> List[Dict[str, Any]]:
    """Identify missing required document categories or uncorroborated critical facts."""
    missing: List[Dict[str, Any]] = []
    present_categories = {e.category for e in evidence_items if e.source_type != "APPLICANT_FORM"}

    category_descriptions = {
        "FINANCIAL": "Primary income proof or bank statement (e.g., salary slip + bank credit statement)",
        "IDENTITY": "Government-issued identity verification document",
        "EMPLOYMENT": "Employment confirmation or tenure verification document",
        "CREDIT": "Independent credit bureau report",
    }

    for cat in REQUIRED_EVIDENCE_CATEGORIES:
        if cat not in present_categories:
            severity = "CRITICAL" if cat in {"FINANCIAL", "CREDIT"} else "HIGH"
            missing.append(
                {
                    "field_or_category": cat,
                    "severity": severity,
                    "description": category_descriptions[cat],
                    "impact": f"Cannot verify {cat.lower()} claims without supporting documentary evidence.",
                    "recommended_action": f"Request {cat.lower()} documentation from applicant or verified source.",
                }
            )

    # Check if at least one independent documentary source backs monthly_income
    doc_facts_keys = {
        fact.get("key")
        for ev in evidence_items
        if ev.source_type != "APPLICANT_FORM"
        for fact in (ev.extracted_facts_json or [])
    }
    if "FINANCIAL" in present_categories and "monthly_income" not in doc_facts_keys:
        missing.append(
            {
                "field_or_category": "monthly_income_fact",
                "severity": "HIGH",
                "description": "No verifiable monthly income figure extracted from uploaded financial documents.",
                "impact": "Self-reported income cannot be cross-checked.",
                "recommended_action": "Upload a legible salary slip or bank statement showing salary credits.",
            }
        )

    if application.previous_repayment_status != "NONE" and "REPAYMENT" not in present_categories and "CREDIT" not in present_categories:
        missing.append(
            {
                "field_or_category": "REPAYMENT",
                "severity": "MEDIUM",
                "description": "Repayment history statement not independently provided.",
                "impact": "Previous repayment claim relies on unverified form input.",
                "recommended_action": "Attach repayment ledger or credit bureau trade-line summary.",
            }
        )

    return missing


def detect_conflicts(
    application: Application, evidence_items: List[EvidenceItem]
) -> List[Conflict]:
    """
    Compare all evidence items (including self-reported form vs uploaded documents and
    document vs document) to detect numerical discrepancies, contradictory statements,
    duplicates, outdated documents, inconsistent dates, and unsupported claims.
    """
    detected: List[Conflict] = []
    now = datetime.now(timezone.utc)

    # 1. Duplicate file hashes
    hash_map: Dict[str, List[EvidenceItem]] = {}
    for ev in evidence_items:
        if ev.file_hash_sha256:
            hash_map.setdefault(ev.file_hash_sha256, []).append(ev)

    for file_hash, items in hash_map.items():
        if len(items) > 1:
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[i.id for i in items],
                    conflict_category="DUPLICATE_RECORD",
                    severity="MEDIUM",
                    title="Duplicate Evidence File Detected",
                    explanation=(
                        f"Identical SHA-256 content ({file_hash[:12]}...) submitted across {len(items)} "
                        f"records: {', '.join(i.source_name for i in items)}."
                    ),
                    potential_impact="May artificially inflate perceived evidence corroboration.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Deduplicate records and ensure distinct independent sources are provided.",
                    details_json={"sha256": file_hash, "sources": [i.source_name for i in items]},
                )
            )

    # 2. Outdated or future-dated documents
    for ev in evidence_items:
        if ev.source_type == "APPLICANT_FORM" or ev.document_date is None:
            continue
        doc_dt = ev.document_date if ev.document_date.tzinfo else ev.document_date.replace(tzinfo=timezone.utc)
        age_days = (now - doc_dt).days
        if age_days < -1:
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id],
                    conflict_category="INCONSISTENT_DATES",
                    severity="HIGH",
                    title=f"Future-Dated Document: {ev.source_name}",
                    explanation=f"Document '{ev.source_name}' carries date {doc_dt.date().isoformat()}, which is in the future relative to evaluation time.",
                    potential_impact="Indicates possible clerical error or tampered document metadata.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Verify original document timestamp with issuing institution.",
                    details_json={"document_date": doc_dt.date().isoformat(), "age_days": age_days},
                )
            )
        elif age_days > 180:
            sev = "HIGH" if age_days > 365 else "MEDIUM"
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id],
                    conflict_category="OUTDATED_INFORMATION",
                    severity=sev,
                    title=f"Outdated Evidence: {ev.source_name}",
                    explanation=f"Document '{ev.source_name}' is {age_days} days old (dated {doc_dt.date().isoformat()}), exceeding the 180-day freshness window.",
                    potential_impact="Applicant's current financial or employment status may have changed since document issue.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Request an updated document issued within the last 90–180 days.",
                    details_json={"document_date": doc_dt.date().isoformat(), "age_days": age_days},
                )
            )

        # Compare document date against application date (> 270 days gap)
        app_dt = application.application_date if application.application_date.tzinfo else application.application_date.replace(tzinfo=timezone.utc)
        if (app_dt - doc_dt).days > 270:
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id],
                    conflict_category="INCONSISTENT_DATES",
                    severity="MEDIUM",
                    title=f"Stale Document Relative to Application Date: {ev.source_name}",
                    explanation=f"'{ev.source_name}' predates the application date ({app_dt.date().isoformat()}) by {(app_dt - doc_dt).days} days.",
                    potential_impact="Evidence period does not align with application window.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Obtain current-period documentation matching application month.",
                    details_json={"document_date": doc_dt.date().isoformat(), "application_date": app_dt.date().isoformat()},
                )
            )

    # 3. Collect facts by key across sources for cross-source comparison
    fact_observations: Dict[str, List[Tuple[EvidenceItem, Any]]] = {}
    for ev in evidence_items:
        for fact in ev.extracted_facts_json or []:
            k = fact.get("key")
            v = fact.get("value")
            if k and v is not None:
                fact_observations.setdefault(k, []).append((ev, v))

    # 3a. Monthly income numerical discrepancy
    income_obs = fact_observations.get("monthly_income", [])
    numeric_incomes: List[Tuple[EvidenceItem, float]] = []
    for ev, val in income_obs:
        try:
            numeric_incomes.append((ev, float(val)))
        except (TypeError, ValueError):
            continue

    if len(numeric_incomes) >= 2:
        vals = [v for _, v in numeric_incomes]
        max_v, min_v = max(vals), min(vals)
        if max_v > 0:
            diff = max_v - min_v
            variance_pct = round((diff / max_v) * 100.0, 2)
            if variance_pct >= 2.0:
                if variance_pct >= 25.0:
                    sev = "CRITICAL"
                elif variance_pct >= 10.0:
                    sev = "HIGH"
                elif variance_pct >= 3.0:
                    sev = "MEDIUM"
                else:
                    sev = "LOW"

                # Special check: if discrepancy is between two documentary sources (e.g. Salary slip vs Bank statement), elevate at least to MEDIUM/HIGH
                doc_only = [item for item in numeric_incomes if item[0].source_type != "APPLICANT_FORM"]
                if len(doc_only) >= 2 and sev == "LOW":
                    sev = "MEDIUM"

                sources_desc = "; ".join(f"{ev.source_name}: ₹{val:,.0f}" for ev, val in numeric_incomes)
                detected.append(
                    Conflict(
                        application_id=application.id,
                        evidence_ids_json=[ev.id for ev, _ in numeric_incomes],
                        conflict_category="NUMERICAL_DISCREPANCY",
                        severity=sev,
                        title="Monthly Income Discrepancy Across Sources",
                        explanation=(
                            f"Reported monthly income differs by {variance_pct}% (₹{diff:,.0f} spread) across sources: {sources_desc}."
                        ),
                        potential_impact="Debt-to-income ratio and loan affordability estimates may be overstated.",
                        resolution_status="UNRESOLVED",
                        recommended_action="Reconcile payroll deductions/net credit with employer HR or audited bank statements before approval.",
                        details_json={
                            "field": "monthly_income",
                            "min_value": min_v,
                            "max_value": max_v,
                            "variance_pct": variance_pct,
                            "observations": [{"source": ev.source_name, "value": val} for ev, val in numeric_incomes],
                        },
                    )
                )

    # 3b. Existing debt contradiction (e.g., applicant claims 0 debt vs credit bureau shows active loan)
    debt_obs = fact_observations.get("existing_debt", [])
    numeric_debts: List[Tuple[EvidenceItem, float]] = []
    for ev, val in debt_obs:
        try:
            numeric_debts.append((ev, float(val)))
        except (TypeError, ValueError):
            continue

    if len(numeric_debts) >= 2:
        vals = [v for _, v in numeric_debts]
        max_d, min_d = max(vals), min(vals)
        if min_d == 0 and max_d > 0:
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id for ev, _ in numeric_debts],
                    conflict_category="CONTRADICTORY_STATEMENT",
                    severity="HIGH" if max_d >= 50000 else "MEDIUM",
                    title="Undisclosed Existing Debt Contradiction",
                    explanation=(
                        f"One source reports ₹0 existing debt while documentary/bureau evidence indicates ₹{max_d:,.0f} in active obligations."
                    ),
                    potential_impact="Undisclosed liabilities distort repayment capacity and signal disclosure risk.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Require applicant explanation and current loan closure/EMI schedule from lender.",
                    details_json={
                        "field": "existing_debt",
                        "observations": [{"source": ev.source_name, "value": val} for ev, val in numeric_debts],
                    },
                )
            )
        elif max_d > 0 and ((max_d - min_d) / max_d) * 100.0 >= 10.0:
            variance_pct = round(((max_d - min_d) / max_d) * 100.0, 2)
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id for ev, _ in numeric_debts],
                    conflict_category="NUMERICAL_DISCREPANCY",
                    severity="HIGH" if variance_pct >= 25.0 else "MEDIUM",
                    title="Existing Debt Figure Mismatch",
                    explanation=f"Existing debt varies by {variance_pct}% across records (₹{min_d:,.0f} vs ₹{max_d:,.0f}).",
                    potential_impact="Total leverage exposure is uncertain.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Verify latest outstanding principal via credit bureau trade-lines.",
                    details_json={"field": "existing_debt", "variance_pct": variance_pct},
                )
            )

    # 3c. Credit score discrepancy
    score_obs = fact_observations.get("credit_score", [])
    numeric_scores: List[Tuple[EvidenceItem, int]] = []
    for ev, val in score_obs:
        try:
            numeric_scores.append((ev, int(float(val))))
        except (TypeError, ValueError):
            continue

    if len(numeric_scores) >= 2:
        scores = [s for _, s in numeric_scores]
        spread = max(scores) - min(scores)
        if spread >= 25:
            sev = "HIGH" if spread >= 75 else "MEDIUM"
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id for ev, _ in numeric_scores],
                    conflict_category="NUMERICAL_DISCREPANCY",
                    severity=sev,
                    title="Credit Score Discrepancy Across Sources",
                    explanation=(
                        f"Credit score varies by {spread} points: "
                        + ", ".join(f"{ev.source_name}: {s}" for ev, s in numeric_scores)
                    ),
                    potential_impact="Risk tier classification depends on which credit score is authoritative.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Use authenticated credit bureau report score and investigate self-reported mismatch.",
                    details_json={"field": "credit_score", "spread": spread},
                )
            )

    # 3d. Repayment status contradiction
    rep_obs = fact_observations.get("repayment_status", [])
    distinct_rep = {str(v).upper() for _, v in rep_obs}
    if len(distinct_rep) > 1:
        if ("SUCCESSFUL" in distinct_rep and ("LATE" in distinct_rep or "DEFAULTED" in distinct_rep)):
            detected.append(
                Conflict(
                    application_id=application.id,
                    evidence_ids_json=[ev.id for ev, _ in rep_obs],
                    conflict_category="CONTRADICTORY_STATEMENT",
                    severity="CRITICAL" if "DEFAULTED" in distinct_rep else "HIGH",
                    title="Contradictory Repayment History",
                    explanation=(
                        "Repayment status conflicts between sources: "
                        + ", ".join(f"{ev.source_name}: {v}" for ev, v in rep_obs)
                    ),
                    potential_impact="Prior delinquency or default strongly elevates future default risk.",
                    resolution_status="UNRESOLVED",
                    recommended_action="Escalate to risk officer and obtain bureau repayment ledger.",
                    details_json={"field": "repayment_status", "values": list(distinct_rep)},
                )
            )

    # 4. Unsupported claims check (no documentary evidence at all or suspicious unverified low-reliability source)
    doc_evidence = [ev for ev in evidence_items if ev.source_type != "APPLICANT_FORM"]
    if not doc_evidence:
        form_ev = next((ev for ev in evidence_items if ev.source_type == "APPLICANT_FORM"), None)
        detected.append(
            Conflict(
                application_id=application.id,
                evidence_ids_json=[form_ev.id] if form_ev else [],
                conflict_category="UNSUPPORTED_CLAIM",
                severity="HIGH",
                title="All Application Claims Uncorroborated",
                explanation="Zero external documents have been uploaded; all financial, employment, and credit values are self-reported claims.",
                potential_impact="Automated approval on unverified claims violates lending controls.",
                resolution_status="UNRESOLVED",
                recommended_action="Upload supporting financial, identity, employment, and credit documents.",
                details_json={"reason": "no_documentary_evidence"},
            )
        )
    else:
        for ev in doc_evidence:
            if ev.reliability_score < 0.45:
                detected.append(
                    Conflict(
                        application_id=application.id,
                        evidence_ids_json=[ev.id],
                        conflict_category="UNSUPPORTED_CLAIM",
                        severity="MEDIUM",
                        title=f"Low-Reliability Evidence Source: {ev.source_name}",
                        explanation=(
                            f"Source '{ev.source_name}' scored {ev.reliability_score:.2f} reliability "
                            f"(status={ev.verification_status}, extraction={ev.extraction_confidence:.2f})."
                        ),
                        potential_impact="Low-trust or malformed source cannot independently validate critical loan criteria.",
                        resolution_status="UNRESOLVED",
                        recommended_action="Verify document authenticity or replace with an official statement.",
                        details_json={"reliability_score": ev.reliability_score},
                    )
                )

    return detected
