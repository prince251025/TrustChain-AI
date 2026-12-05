# TrustChain AI — Testing Guide

## 1. Backend Tests (Pytest + HTTPX)
The backend test suite tests health, application creation, PDF/CSV/JSON/TXT parsing, SHA-256 provenance, cross-source conflict detection, NetworkX evidence graph generation, policy enforcement, tamper detection on SHA-256 hash chains, outcome feedback, calibration, error attribution, invalid inputs, and demo isolation.

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

## 2. Frontend Unit & Integration Tests (Vitest + React Testing Library)
Tests dashboard rendering, API state management, New Decision workflow validation, and "How It Works" modal:

```powershell
cd frontend
npm test
```

## 3. Frontend Production Type-Check & Build
```powershell
cd frontend
npm run build
```

## 4. End-to-End Tests (Playwright)
Ensure both backend (`http://localhost:8000`) and frontend (`http://localhost:5173`) are running, then execute:

```powershell
cd frontend
npx playwright install chromium
npm run test:e2e
```
