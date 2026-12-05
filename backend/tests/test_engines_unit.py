from __future__ import annotations

import io
import pandas as pd


def _make_xlsx_bytes(rows: list[dict]) -> bytes:
    df = pd.DataFrame(rows)
    buf = io.BytesIO()
    with pd.ExcelWriter(buf, engine="openpyxl") as writer:
        df.to_excel(writer, index=False)
    return buf.getvalue()


def test_xlsx_upload_and_malformed_pdf_graceful_handling(client):
    app_resp = client.post(
        "/api/applications",
        json={
            "applicant_name": "XLSX & Malformed Test",
            "requested_amount": 250000,
            "monthly_income": 60000,
            "employment_type": "SALARIED",
            "employment_duration_months": 20,
            "credit_score": 740,
            "existing_debt": 20000,
            "previous_repayment_status": "SUCCESSFUL",
        },
    )
    assert app_resp.status_code == 201
    app_id = app_resp.json()["id"]

    xlsx_bytes = _make_xlsx_bytes([{"date": "2026-11-10", "monthly_income": 60000, "existing_debt": 20000}])
    up_xlsx = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "FINANCIAL", "source_name": "Payroll Ledger XLSX"},
        files={
            "file": (
                "payroll.xlsx",
                xlsx_bytes,
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert up_xlsx.status_code == 201, up_xlsx.text
    assert up_xlsx.json()["verification_status"] == "PARSED"

    # Malformed PDF should not crash server; marked UPLOADED with parse_error metadata
    up_bad_pdf = client.post(
        "/api/evidence/upload",
        data={"application_id": app_id, "category": "IDENTITY", "source_name": "Corrupt PDF"},
        files={"file": ("corrupt.pdf", b"not-a-valid-pdf-stream", "application/pdf")},
    )
    assert up_bad_pdf.status_code == 201
    bad_ev = up_bad_pdf.json()
    assert bad_ev["verification_status"] == "UPLOADED"
    assert bad_ev["metadata_json"]["parse_status"] == "FAILED"


def test_policy_update_and_settings_validation(client):
    pols = client.get("/api/policies").json()
    assert len(pols) >= 7
    first = pols[0]

    upd = client.put(f"/api/policies/{first['id']}", json={"is_active": False})
    assert upd.status_code == 200
    assert upd.json()["version"] == first["version"] + 1
    assert upd.json()["is_active"] is False

    # Restore active
    client.put(f"/api/policies/{first['id']}", json={"is_active": True})

    # Invalid threshold ordering rejected
    bad_set = client.put(
        "/api/settings",
        json={"confidence_high_threshold": 60, "confidence_medium_threshold": 75},
    )
    assert bad_set.status_code == 400
