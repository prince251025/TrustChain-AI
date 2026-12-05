# Start TrustChain AI Frontend (Vite + React)
$ErrorActionPreference = "Stop"
if (-not (Test-Path "frontend\node_modules")) {
    Write-Error "Frontend node_modules missing. Run .\setup.ps1 first."
}
Write-Host "Starting TrustChain AI Frontend on http://localhost:5173" -ForegroundColor Cyan
Push-Location frontend
npm run dev
Pop-Location
