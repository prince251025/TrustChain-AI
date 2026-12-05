from __future__ import annotations

import io
import json

import fitz
import pandas as pd

from app.database.session import SessionLocal
from app.models.audit import AuditRecord


def _make_pdf_bytes(text: str) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), text)
    return doc.tobytes()


def _make_csv_bytes(rows: list[dict]) -> bytes:
    df = pd.DataFrame(rows)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    return buf.getvalue().encode("utf-8")


def test_health_check(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "healthy"
    assert body["demo_mode"] is True
    assert body["llm_enabled"] is False


def test_full_application_conflict_graph_audit_feedback_workflow(client):
    # 1. Create Rahul Sharma conflict scenario
    app_resp = client.post(
        "/api/applications",
        json={
            "applicant_name": "Rahul Sharma Test",
            "requested_amount": 500000,
            "monthly_income": 50000,
            "employment_type": "SALARIED",
            "employment_duration_months": 24,
            "credit_score": 780,
            "existing_debt": 100000,
            "previous_repayment_status": "SUCCESSFUL",
        },
    )
    assert app_resp.status_code == 201, app_resp.text
    app_id = app_resp.json()["id"]

    # 2. Upload PDF salary slip (50,000)
    pdf_bytes = _make_pdf_bytes(
        "Employer: Acme Corp\nMonthly Salary: INR 50,000\nEmployment Duration: 24 months\nDocument Date: 2026-11-15"
    )
    up1 = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "FINANCIAL", "source_name": "Salary Slip PDF"},
        files={"file": ("salary_slip.pdf", pdf_bytes, "application/pdf")},
    )
    assert up1.status_code == 201, up1.text
    ev1 = up1.json()
    assert ev1["verification_status"] == "PARSED"
    assert ev1["file_hash_sha256"]
    assert any(f["key"] == "monthly_income" and f["value"] == 50000.0 for f in ev1["extracted_facts_json"])

    # 3. Upload CSV bank statement (48,000 -> discrepancy)
    csv_bytes = _make_csv_bytes(
        [
            {"date": "2026-11-01", "description": "Salary Credit NEFT", "credit": 48000},
            {"date": "2026-10-01", "description": "Salary Credit NEFT", "credit": 48000},
        ]
    )
    up2 = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "FINANCIAL", "source_name": "Bank Statement CSV"},
        files={"file": ("bank_statement.csv", csv_bytes, "text/csv")},
    )
    assert up2.status_code == 201, up2.text

    # 4. Upload JSON credit report + TXT identity + TXT employment
    credit_json = json.dumps(
        {
            "credit_score": 780,
            "existing_debt": 100000,
            "repayment_status": "SUCCESSFUL",
            "document_date": "2026-11-20",
        }
    ).encode("utf-8")
    up3 = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "CREDIT", "source_name": "Credit Bureau JSON"},
        files={"file": ("credit_report.json", credit_json, "application/json")},
    )
    assert up3.status_code == 201

    up4 = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "IDENTITY", "source_name": "KYC Identity"},
        files={"file": ("kyc.txt", b"Identity Verified: PAN Confirmed\nDate: 2026-11-01", "text/plain")},
    )
    assert up4.status_code == 201

    up5 = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "EMPLOYMENT", "source_name": "Employment Letter"},
        files={"file": ("emp.txt", b"Employer: Acme Corp\nEmployment Duration: 24 months\nDate: 2026-11-01", "text/plain")},
    )
    assert up5.status_code == 201

    # 5. Run Decision Engine
    dec_resp = client.post("/api/decisions/analyze", json={"application_id": app_id})
    assert dec_resp.status_code == 201, dec_resp.text
    dec = dec_resp.json()
    assert dec["result"] in {"NEEDS_REVIEW", "APPROVE"}
    assert dec["conflicts_count"] >= 1
    assert dec["confidence_breakdown_json"]["positive_contributions"]

    # 6. Check conflicts specifically detected income discrepancy
    conf_resp = client.get(f"/api/decisions/{dec['id']}/conflicts")
    assert conf_resp.status_code == 200
    conflicts = conf_resp.json()
    assert any(c["conflict_category"] == "NUMERICAL_DISCREPANCY" for c in conflicts)

    # 7. Check NetworkX evidence graph
    graph_resp = client.get(f"/api/decisions/{dec['id']}/graph")
    assert graph_resp.status_code == 200
    graph = graph_resp.json()
    assert graph["stats"]["total_nodes"] >= 8
    assert any(n["type"] == "Conflict" for n in graph["nodes"])
    assert any(n["type"] == "Decision" for n in graph["nodes"])

    # 8. Audit record, export & integrity verification
    audit_resp = client.get(f"/api/decisions/{dec['id']}/audit")
    assert audit_resp.status_code == 200
    audit = audit_resp.json()
    audit_id = audit["id"]

    verify_resp = client.post(f"/api/audit/verify/{audit_id}")
    assert verify_resp.status_code == 200
    assert verify_resp.json()["overall_valid"] is True

    export_resp = client.get(f"/api/audit/{audit_id}/export")
    assert export_resp.status_code == 200
    assert "record_hash" in export_resp.json()

    # 9. Submit actual outcome and confirm feedback + audit event
    fb_resp = client.post(
        "/api/feedback",
        json={
            "decision_id": dec["id"],
            "actual_outcome": "SUCCESS",
            "observation_period_days": 180,
            "repayment_status": "PAID_ON_TIME",
            "financial_loss": 0,
            "feedback_notes": "All EMIs paid smoothly.",
        },
    )
    assert fb_resp.status_code == 201, fb_resp.text
    assert fb_resp.json()["outcome"]["actual_outcome"] == "SUCCESS"


def test_tamper_detection_on_audit_record(client):
    # Create app & decision
    app_resp = client.post(
        "/api/applications",
        json={
            "applicant_name": "Tamper Check User",
            "requested_amount": 100000,
            "monthly_income": 60000,
            "employment_type": "SALARIED",
            "employment_duration_months": 18,
            "credit_score": 760,
            "existing_debt": 0,
            "previous_repayment_status": "SUCCESSFUL",
        },
    )
    app_id = app_resp.json()["id"]
    dec = client.post("/api/decisions/analyze", json={"application_id": app_id}).json()
    audit = client.get(f"/api/decisions/{dec['id']}/audit").json()

    # Mutate payload directly in DB to simulate tampering
    db = SessionLocal()
    try:
        row = db.query(AuditRecord).filter(AuditRecord.id == audit["id"]).first()
        mutated = dict(row.payload_json)
        mutated["decision"] = {"result": "APPROVE", "explanation": "Tampered!"}
        row.payload_json = mutated
        db.commit()
    finally:
        db.close()

    verify_resp = client.post(f"/api/audit/verify/{audit['id']}")
    assert verify_resp.status_code == 200
    v = verify_resp.json()
    assert v["record_hash_valid"] is False
    assert v["overall_valid"] is False


def test_unsupported_file_and_invalid_inputs(client):
    app_resp = client.post(
        "/api/applications",
        json={
            "applicant_name": "Invalid Input User",
            "requested_amount": 100000,
            "monthly_income": 50000,
            "employment_type": "SALARIED",
            "employment_duration_months": 12,
            "credit_score": 720,
        },
    )
    app_id = app_resp.json()["id"]

    # Unsupported .exe upload rejected
    bad_upload = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "FINANCIAL"},
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
    )
    assert bad_upload.status_code == 400

    # Invalid credit score rejected
    bad_app = client.post(
        "/api/applications",
        json={
            "applicant_name": "Bad Score",
            "requested_amount": 100000,
            "monthly_income": 50000,
            "employment_type": "SALARIED",
            "employment_duration_months": 12,
            "credit_score": 150,
        },
    )
    assert bad_app.status_code == 422


def test_demo_dataset_load_analytics_and_clear(client):
    load_resp = client.post("/api/demo/load?run_decisions=true")
    assert load_resp.status_code == 200
    body = load_resp.json()
    assert body["applications_created"] >= 10
    assert body["decisions_generated"] >= 10

    overview = client.get("/api/analytics/overview").json()
    assert overview["kpis"]["total_decisions"] >= 10
    assert overview["kpis"]["evidence_conflicts_detected"] >= 3

    errors = client.get("/api/errors").json()
    assert len(errors) >= 1

    cal = client.get("/api/calibration").json()
    assert len(cal) >= 1

    # Ensure clearing demo data does not delete user-created applications
    user_apps_before = client.get("/api/applications?is_demo=false").json()
    clear_resp = client.delete("/api/demo/clear")
    assert clear_resp.status_code == 200
    user_apps_after = client.get("/api/applications?is_demo=false").json()
    assert len(user_apps_after) == len(user_apps_before)
