# Start TrustChain AI Full Stack (Backend + Frontend)
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

Write-Host "Launching TrustChain AI..." -ForegroundColor Cyan
Write-Host "  Backend API : http://localhost:8000" -ForegroundColor Green
Write-Host "  Swagger Docs: http://localhost:8000/docs" -ForegroundColor Green
Write-Host "  Frontend UI : http://localhost:5173" -ForegroundColor Green

Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root'; .\start-backend.ps1"
Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$root'; .\start-frontend.ps1"
