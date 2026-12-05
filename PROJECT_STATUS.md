# TrustChain AI — Project Status

**Tagline:** Every Decision Has Evidence. Every Outcome Builds Trust.

## Current Phase
- Phase 12: Automated test suites passing; performing live server verification, Git commit, GitHub upload, and live deployment check.

## Completed Features
- [x] Backend architecture: FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic initial migration (`0252cf91a5cc_initial_schema.py`)
- [x] Document parsing & SHA-256 provenance engine (PyMuPDF PDF, Pandas CSV/XLSX, JSON, TXT)
- [x] Conflict detection & missing info engine (numerical discrepancies, contradictions, duplicates, outdated docs, unsupported claims)
- [x] Configurable versioned policy engine (`POL-001` to `POL-007`)
- [x] Explainable confidence engine + `IsotonicRegression` calibration + Brier score & ECE
- [x] Tamper-evident SHA-256 hash-chained audit trail + JSON/Markdown export + integrity verification
- [x] NetworkX evidence graph service + React Flow interactive visualization with Node Provenance Inspector
- [x] Outcome feedback & root-cause error attribution (`CONFIRMED` vs `HYPOTHESIS` vs `INSUFFICIENT_EVIDENCE`)
- [x] 11-scenario demonstration dataset with safe `is_demo` isolation
- [x] Complete React + TypeScript + Tailwind CSS frontend (all 10 sidebar sections + DecisionDetails)
- [x] Frontend TypeScript & Vite production build verified (`dist/` built cleanly)
- [x] Frontend Vitest unit tests passed (3/3)
- [x] Backend Pytest integration & engine unit tests passed (7/7)
- [x] Windows PowerShell scripts (`setup.ps1`, `start-backend.ps1`, `start-frontend.ps1`, `start-all.ps1`)
- [x] Dockerfiles, `docker-compose.yml`, `README.md`, `ARCHITECTURE.md`, `API_DOCUMENTATION.md`, `TESTING.md`, `DEMO_GUIDE.md`

## Features in Progress
- [ ] GitHub repository push (`prince251025`) & global live deployment link

## Tests Passed
- Backend `pytest -v`: **7/7 PASSED**
- Frontend `tsc -b && vite build`: **PASSED**
- Frontend `vitest run`: **3/3 PASSED**

## Known Limitations
- Local SQLite fallback used when PostgreSQL is not running locally; PostgreSQL supported via `DATABASE_URL` and `docker-compose.yml`.
- Local SHA-256 hash chaining detects row modifications inside the DB but requires external WORM anchoring to defend against full DB-admin chain rewrites.

## Current Startup Instructions
Run `.\setup.ps1` once, then `.\start-all.ps1` (Frontend: `http://localhost:5173`, Backend: `http://localhost:8000`, Swagger: `http://localhost:8000/docs`).
