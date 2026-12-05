# Start TrustChain AI Backend (FastAPI)
$ErrorActionPreference = "Stop"
if (-not (Test-Path "backend\.venv\Scripts\uvicorn.exe")) {
    Write-Error "Backend virtualenv missing. Run .\setup.ps1 first."
}
Write-Host "Starting TrustChain AI Backend on http://localhost:8000 (Docs: http://localhost:8000/docs)" -ForegroundColor Cyan
Push-Location backend
& .\.venv\Scripts\uvicorn.exe app.main:app --host 0.0.0.0 --port 8000 --reload
Pop-Location
