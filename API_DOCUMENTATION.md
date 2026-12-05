# TrustChain AI — REST API Documentation

Base URL (local): `http://localhost:8000/api`  
Interactive Swagger UI: `http://localhost:8000/docs`

## Health
- `GET /health` — Returns service health, `demo_mode`, and `llm_enabled`.

## Applications
- `POST /api/applications` — Create a new loan application and baseline self-reported `APPLICANT_FORM` evidence claims.
- `GET /api/applications` — List applications (filterable by `status`, `is_demo`, pagination `limit`/`offset`).
- `GET /api/applications/{id}` — Retrieve single application details.

## Evidence & Conflicts
- `POST /api/evidence/upload` — Multipart upload (`application_id`, `category`, `source_name`, `file`). Validates extension (`.pdf`, `.csv`, `.xlsx`, `.json`, `.txt`), enforces size limits, computes SHA-256, parses normalized facts, and scores reliability.
- `GET /api/evidence` — List evidence items across applications (filterable by `category`, `verification_status`, `include_form_claims`).
- `GET /api/evidence/{id}` — Get single evidence item.
- `PATCH /api/evidence/{id}/verify` — Update verification status (`UPLOADED`, `PARSED`, `VALIDATED`, `INDEPENDENTLY_VERIFIED`).
- `GET /api/applications/{id}/evidence` — List evidence for a specific application.
- `GET /api/conflicts` — List detected conflicts (filterable by `severity`, `resolution_status`, `application_id`).
- `PATCH /api/conflicts/{id}` — Update conflict resolution status (`UNRESOLVED`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`).

## Decisions & Evidence Graph
- `POST /api/decisions/analyze` — Execute the 9-stage self-auditing decision pipeline for `{"application_id": "..."}`.
- `GET /api/decisions` — List decisions (filterable by `result`, `confidence_level`, `has_conflicts`, `has_missing_info`, `search`).
- `GET /api/decisions/{id}` — Get full decision breakdown.
- `GET /api/decisions/{id}/conflicts` — Get conflicts linked to a decision.
- `GET /api/decisions/{id}/audit` — Get latest audit record for a decision.
- `GET /api/decisions/{id}/graph` — Get NetworkX-generated React Flow graph (`nodes`, `edges`, `stats`).

## Audit Trails
- `GET /api/audit` — List audit chain events.
- `POST /api/audit/verify/{audit_id}` — Recompute SHA-256 digest and verify predecessor hash chain link.
- `GET /api/audit/{audit_id}/export` — Download machine-readable JSON audit file.
- `GET /api/audit/{audit_id}/report` — Download human-readable Markdown audit report.

## Outcome Feedback, Calibration & Error Attribution
- `POST /api/feedback` — Submit actual outcome (`SUCCESS`, `FAILURE`, `PARTIAL_SUCCESS`, `PENDING`, `UNKNOWN`); triggers error attribution and versioned calibration update.
- `GET /api/feedback` — List recorded outcomes.
- `GET /api/decisions/{id}/outcome` — List outcomes for a specific decision.
- `GET /api/errors` — List error attribution records (filterable by `error_category`, `severity`).
- `GET /api/calibration` — List calibration version history.

## Analytics, Policies, Settings & Demo
- `GET /api/analytics/overview` — Dashboard KPIs, distributions, trends, recent decisions & audit chain events.
- `GET /api/analytics/performance` — Filterable calibration, reliability, and error analytics.
- `GET /api/policies` / `POST /api/policies` / `PUT /api/policies/{id}` — Manage versioned policies.
- `GET /api/settings` / `PUT /api/settings` — Manage confidence thresholds and calibration minimum sample threshold.
- `POST /api/demo/load` — Load 11 realistic demo loan scenarios.
- `POST /api/demo/run-all` — Run decision engine on pending demo applications.
- `DELETE /api/demo/clear` — Delete only `is_demo=true` records while preserving user records.
