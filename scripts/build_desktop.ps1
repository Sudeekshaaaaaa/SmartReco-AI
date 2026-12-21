<#
.SYNOPSIS
    Build the complete SmartReco AI Windows Desktop Application and NSIS Installer (.exe).
#>

[CmdletBinding()]
param(
    [switch]$SkipBackend,
    [switch]$SkipFrontend,
    [switch]$DirOnly
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$FrontendDir = Join-Path $RepoRoot "frontend"
$DesktopDir = Join-Path $RepoRoot "desktop"
$PythonExe = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$SeedDb = Join-Path $DesktopDir "assets\seed\smartreco.db"

if (-not $SkipFrontend) {
    Write-Host "[1/3] Building production React frontend..." -ForegroundColor Cyan
    Push-Location $FrontendDir
    try {
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend build failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
}

if (-not $SkipBackend) {
    Write-Host "[2/3] Building standalone Python backend executable..." -ForegroundColor Cyan
    & (Join-Path $PSScriptRoot "build_backend.ps1")
    if ($LASTEXITCODE -ne 0) {
        throw "Backend build failed with exit code $LASTEXITCODE"
    }
}

if (-not (Test-Path $SeedDb)) {
    throw "Initial SQLite snapshot not found at: $SeedDb"
}

Write-Host "[3/3] Packaging Electron app & Windows installer..." -ForegroundColor Cyan
Push-Location $DesktopDir
try {
    $env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
    if ($DirOnly) {
        & npm.cmd run pack:dir
    } else {
        & npm.cmd run dist:win
    }
    if ($LASTEXITCODE -ne 0) {
        throw "electron-builder failed with exit code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

$InstallerDir = Join-Path $RepoRoot "packaging\installer"
Write-Host "Desktop packaging complete. Output directory: $InstallerDir" -ForegroundColor Green
Get-ChildItem -Path $InstallerDir -Filter "*.exe" -ErrorAction SilentlyContinue | Select-Object Name, Length, LastWriteTime
