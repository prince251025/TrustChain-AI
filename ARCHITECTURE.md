# TrustChain AI — System Architecture

## 1. Architectural Overview
TrustChain AI separates ingestion, deterministic evidence evaluation, graph modeling, cryptographic audit logging, and statistical calibration into clean modular layers:

```mermaid
flowchart LR
    UI["React + Vite + TypeScript UI\n(Tailwind, Recharts, React Flow)"] -->|REST JSON / Multipart| API["FastAPI REST API\n(Pydantic v2 Validation)"]

    subgraph Engine["Self-Auditing Decision Pipeline"]
        DP["Document Parser\n(PyMuPDF, Pandas, OpenPyXL)"] --> PV["Provenance & Reliability\n(SHA-256 + Freshness + Source Trust)"]
        PV --> CD["Conflict & Missing Info Engine\n(Cross-Source Discrepancies)"]
        CD --> PE["Configurable Policy Engine\n(Mandatory Guards + Versioning)"]
        PE --> CE["Explainable Confidence Engine\n(Weighted Factors + Penalties)"]
        CE --> DE["Decision Generator\n(APPROVE / REJECT / NEEDS_REVIEW)"]
    end

    API --> Engine
    DE --> AG["NetworkX Evidence Graph\n(Nodes & Typed Provenance Edges)"]
    DE --> AT["Tamper-Evident Audit Service\n(SHA-256 Hash-Chained JSON)"]
    DE --> DB[("PostgreSQL Primary\n/ SQLite Fallback")]

    OF["Outcome Feedback Service\n(Immutable Events)"] --> CAL["Calibration Service\n(Isotonic Regression, Brier, ECE)"]
    OF --> EA["Error Attribution Engine\n(Confirmed vs Hypothesis Root Causes)"]
    CAL --> CE
    EA --> DB
```

---

## 2. Database Schema
All persistence models live in `backend/app/models/` and are managed via Alembic migrations (`backend/app/database/migrations/`):
- **`applications`**: Loan applicant metadata, stated financials, status (`DRAFT`, `DECIDED`), `is_demo` isolation flag.
- **`evidence_items`**: Ingested document metadata, `file_hash_sha256`, `verification_status` (`UPLOADED`, `PARSED`, `VALIDATED`, `INDEPENDENTLY_VERIFIED`), `fact_type` (`OBSERVED`, `INFERRED`, `UNVERIFIED_CLAIM`), `reliability_score`, `extraction_confidence`, `extracted_facts_json`.
- **`conflicts`**: Detected discrepancies (`NUMERICAL_DISCREPANCY`, `CONTRADICTORY_STATEMENT`, `DUPLICATE_RECORD`, `OUTDATED_INFORMATION`, `INCONSISTENT_DATES`, `UNSUPPORTED_CLAIM`), `severity` (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `resolution_status`.
- **`policies`**: Versioned rules (`POL-001` through `POL-007`) with JSON threshold configurations and `MANDATORY` / `WARNING` enforcement.
- **`decisions`**: Final result (`APPROVE`, `REJECT`, `NEEDS_REVIEW`), confidence score & breakdown, policy evaluation snapshot, missing info, risk indicators, and explanation.
- **`audit_records`**: Monotonic `sequence_number`, `previous_hash`, `record_hash` (SHA-256), and complete machine-readable `payload_json`.
- **`outcomes`** & **`feedback_events`**: Append-only outcome observations linked to decisions, evaluating `prediction_correct` and `eligible_for_learning`.
- **`error_attributions`**: Root-cause diagnostics when predictions diverge from observed outcomes.
- **`calibration_versions`**: Versioned calibration snapshots (`INSUFFICIENT_DATA`, `ACTIVE`, `ARCHIVED`) storing Brier score, ECE, reliability diagram bins, and isotonic parameters.
- **`system_settings`**: Configurable confidence thresholds and calibration minimum sample settings.

---

## 3. Confidence Calculation Methodology
Confidence is explicitly **not** probability of loan repayment; it measures **evidence quality, completeness, agreement, and verification depth**:
- **Evidence Extraction Quality** (25 pts max)
- **Source Reliability & Verification** (25 pts max)
- **Evidence Completeness across Financial, Credit, Identity, Employment** (20 pts max)
- **Cross-Source Agreement** (15 pts max)
- **Historical Performance Prior** (15 pts max)
- **Explicit Deductions**: Unresolved conflicts (`LOW -4`, `MEDIUM -10`, `HIGH -18`, `CRITICAL -28`, capped at `-45`) and missing information (`-4` to `-8` each, capped at `-28`).

When eligible labeled outcomes reach `CALIBRATION_MIN_SAMPLES` (default `5`), `calibration_service.py` fits a versioned `IsotonicRegression` curve, tracks Brier score and Expected Calibration Error (ECE), and archives previous calibration versions without mutating historical decisions.

---

## 4. Audit Hash-Chain Design & Limitations
Each `AuditRecord` computes:
```text
record_hash = SHA256(previous_hash + "|" + canonical_json(payload))
```
Record #1 anchors to `"GENESIS"`. Verification recomputes `record_hash` and confirms `previous_hash == predecessor.record_hash`.  
**Limitation:** Local hash chaining detects isolated row tampering or ordering gaps inside the database, but cannot prevent compromise if an adversary with full DB write access rewrites the entire chain from genesis. Production deployments should periodically anchor root hashes to external WORM storage.
