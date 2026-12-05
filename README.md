# TrustChain AI — Self-Auditing AI Decision Engine

**Tagline:** *"Every Decision Has Evidence. Every Outcome Builds Trust."*

> **Important Demonstration Notice:** TrustChain AI is an explainable decision-intelligence demonstration platform built around a simulated loan-approval scenario. It does not provide real lending or credit-scoring services and avoids using protected personal characteristics in decisions.

---

## 1. Problem Statement
Traditional AI systems produce opaque outputs (e.g., `APPROVE`) without verifiable answers to critical governance questions:
- Which evidence was used and where did it come from?
- Was the evidence independently verified or merely self-reported/parsed?
- Did multiple sources contradict each other, or was key information missing?
- How was confidence computed, and is it statistically calibrated?
- What policy rules constrained the outcome?
- When reality disagrees with a decision, **why** did the AI get it wrong?

## 2. Proposed Solution & Core Innovations
TrustChain AI is an end-to-end **self-auditing AI decision engine** built on seven deeply integrated capabilities:
1. **Evidence Collection & Provenance**: Parses PDF (`PyMuPDF`), CSV/XLSX (`Pandas`/`openpyxl`), JSON, and TXT documents; computes SHA-256 digests; distinguishes `UPLOADED`, `PARSED`, `VALIDATED`, and `INDEPENDENTLY_VERIFIED` states alongside `OBSERVED` vs `UNVERIFIED_CLAIM` facts.
2. **Conflict Detection Engine**: Cross-checks stated application claims and documents to detect numerical discrepancies (e.g., ₹50,000 salary slip vs ₹48,000 bank statement), undisclosed liabilities, duplicate files, outdated documents, and missing required evidence.
3. **Explainable Confidence Engine**: Decomposes confidence into transparent weighted positive factors and explicit conflict/missing penalties, paired with `IsotonicRegression` calibration, Brier score, and Expected Calibration Error (ECE) when enough labeled outcomes exist (otherwise explicitly displaying *"Calibration data insufficient"*).
4. **Configurable Policy Engine**: Versioned policy rules (`PASS`, `FAIL`, `WARNING`, `NOT_EVALUATED`) where mandatory constraints cannot be overridden by high confidence.
5. **Interactive Evidence Graph**: `NetworkX` backend graph rendered in `React Flow` with typed nodes (`Applicant`, `Application`, `Source`, `Evidence`, `ExtractedFact`, `Conflict`, `Policy`, `Decision`, `Outcome`) and provenance inspector.
6. **Tamper-Evident Machine-Readable Audit Trails**: Immutable JSON decision traces with SHA-256 hash chaining, integrity verification, and downloadable JSON/Markdown reports.
7. **Outcome Feedback & Error Attribution**: Controlled feedback loop storing immutable outcome events, recomputing versioned calibration models, and attributing prediction errors (`CONFIRMED` vs `HYPOTHESIS` vs `INSUFFICIENT_EVIDENCE`).

---

## 3. Technology Stack
- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide React, Recharts, React Router, TanStack React Query, React Flow (`@xyflow/react`), Vitest, React Testing Library, Playwright.
- **Backend**: Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, PyMuPDF, Pandas, OpenPyXL, NumPy, Scikit-learn, NetworkX, HTTPX, Pytest.
- **Database**: PostgreSQL primary (`DATABASE_URL`) with automatic SQLite local fallback (`trustchain.db`).
- **AI Mode**: 100% functional in **DEMO MODE** with deterministic Python analysis (no paid API key required). Optional LLM explanation enhancement supported via `LLM_PROVIDER` + `LLM_API_KEY`.

---

## 4. Folder Structure
```text
TrustChain-AI/
├── backend/
│   ├── app/
│   │   ├── api/routes/         # FastAPI endpoints (applications, evidence, decisions, graph, audit, feedback, analytics, policies)
│   │   ├── core/               # Security, file validation, exceptions, logging
│   │   ├── database/           # SQLAlchemy engine, session, Alembic migrations
│   │   ├── models/             # ORM models (Application, EvidenceItem, Conflict, Policy, Decision, AuditRecord, Outcome, ErrorAttribution, CalibrationVersion)
│   │   ├── schemas/            # Pydantic validation & response schemas
│   │   ├── services/           # Document parser, provenance, conflict, confidence, policy, decision, graph, audit, calibration, error attribution, demo
│   │   └── main.py             # FastAPI app & lifespan
│   ├── tests/                  # Pytest API & integration tests
│   ├── alembic.ini
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/         # Layout, badges, confidence breakdown, states
│   │   ├── contexts/           # Light/Dark theme context
│   │   ├── pages/              # Overview, NewDecision, DecisionHistory, DecisionDetails, EvidenceExplorer, EvidenceGraph, AuditTrails, OutcomeFeedback, ErrorAttribution, Analytics, Settings
│   │   ├── services/           # Typed REST API client
│   │   ├── types/              # TypeScript interfaces
│   │   └── test/               # Vitest + React Testing Library specs
│   ├── package.json
│   └── Dockerfile
├── docker-compose.yml
├── .env.example
├── setup.ps1
├── start-backend.ps1
├── start-frontend.ps1
├── start-all.ps1
├── ARCHITECTURE.md
├── API_DOCUMENTATION.md
├── TESTING.md
└── DEMO_GUIDE.md
```

---

## 5. Quick Start (Windows 10/11)
1. **Run one-time setup** (creates `.env`, Python `.venv`, runs Alembic migrations, installs npm packages):
   ```powershell
   .\setup.ps1
   ```
2. **Start both Backend & Frontend**:
   ```powershell
   .\start-all.ps1
   ```
   - **Frontend UI**: http://localhost:5173
   - **Backend API**: http://localhost:8000
   - **Swagger Docs**: http://localhost:8000/docs

### Manual Startup (Linux / macOS / Windows)
**Backend:**
```bash
cd backend
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

### Docker Compose (with PostgreSQL 16)
```bash
docker compose up --build
```

### Netlify Cloud Deployment (Global Live App)
TrustChain AI also includes [netlify.toml](netlify.toml) and a Netlify Functions + Netlify Blobs API layer ([netlify/functions/api.mts](netlify/functions/api.mts)), allowing the entire frontend and backend API to run live on Netlify with zero external server dependencies.


---

## 6. Documentation Index
- [ARCHITECTURE.md](ARCHITECTURE.md) — System architecture & Mermaid diagrams, database schema, confidence & audit design
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md) — Complete REST API reference
- [TESTING.md](TESTING.md) — Backend, frontend, and end-to-end test commands
- [DEMO_GUIDE.md](DEMO_GUIDE.md) — 5-minute hackathon judge walkthrough

---

## 7. Limitations & Future Improvements
- **Hash-Chain Scope**: Local SHA-256 hash chaining detects post-hoc modifications to database payloads/ordering, but cannot prevent tampering if an attacker with full DB write access rewrites the entire chain; production deployments should anchor periodic root hashes to external WORM/append-only storage.
- **Calibration Sample Size**: Statistical calibration requires sufficient matured, labeled outcomes; below the configured threshold (`CALIBRATION_MIN_SAMPLES=5`), TrustChain explicitly warns *"Calibration data insufficient"*.
- **Future Expansion**: Healthcare triage auditing, insurance claims verification, procurement fraud detection, and automated regulatory compliance monitoring.
