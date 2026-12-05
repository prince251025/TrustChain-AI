# TrustChain AI — Windows Setup Script
$ErrorActionPreference = "Stop"

Write-Host "=== TrustChain AI Setup ===" -ForegroundColor Cyan

# Check Python
if (-not (Get-Command python -ErrorAction SilentlyContinue)) {
    Write-Error "Python is not installed or not on PATH. Please install Python 3.11+."
}
Write-Host "Python:" (python --version)

# Check Node.js
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js is not installed or not on PATH. Please install Node.js 20+."
}
Write-Host "Node.js:" (node --version)

# Environment file
if (-not (Test-Path ".env")) {
    Copy-Item ".env.example" ".env"
    Write-Host "Created .env from .env.example" -ForegroundColor Green
} else {
    Write-Host "Preserved existing .env file" -ForegroundColor Yellow
}

if (-not (Test-Path "backend\.env")) {
    Copy-Item ".env.example" "backend\.env"
    Write-Host "Created backend\.env" -ForegroundColor Green
}

if (-not (Test-Path "frontend\.env")) {
    "VITE_API_BASE_URL=http://localhost:8000/api" | Out-File -FilePath "frontend\.env" -Encoding utf8
    Write-Host "Created frontend\.env" -ForegroundColor Green
}

# Backend venv & dependencies
if (-not (Test-Path "backend\.venv")) {
    Write-Host "Creating Python virtual environment..." -ForegroundColor Cyan
    python -m venv backend\.venv
}
Write-Host "Installing backend dependencies..." -ForegroundColor Cyan
& backend\.venv\Scripts\pip.exe install -r backend\requirements.txt

# Initialize database via Alembic
Write-Host "Initializing database migrations..." -ForegroundColor Cyan
Push-Location backend
& .\.venv\Scripts\alembic.exe upgrade head
Pop-Location

# Frontend dependencies
Write-Host "Installing frontend dependencies..." -ForegroundColor Cyan
Push-Location frontend
npm install
Pop-Location

Write-Host "`nSetup complete! Run .\start-all.ps1 to launch TrustChain AI." -ForegroundColor Green
