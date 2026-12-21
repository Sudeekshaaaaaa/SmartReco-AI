<#
.SYNOPSIS
    Build the standalone SmartReco AI Python backend executable using PyInstaller (--onedir).
#>

[CmdletBinding()]
param(
    [switch]$Clean = $true
)

$ErrorActionPreference = "Stop"

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$PythonExe = Join-Path $RepoRoot ".venv\Scripts\python.exe"
$SpecFile = Join-Path $RepoRoot "packaging\smartreco-backend.spec"
$DistDir = Join-Path $RepoRoot "packaging\dist"
$WorkDir = Join-Path $RepoRoot "packaging\build"
$OutputExe = Join-Path $DistDir "smartreco-backend\smartreco-backend.exe"

if (-not (Test-Path $PythonExe)) {
    throw "Virtual environment Python not found at: $PythonExe"
}

if (-not (Test-Path $SpecFile)) {
    throw "PyInstaller spec file not found at: $SpecFile"
}

& $PythonExe -m PyInstaller --version | Out-Null
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller is not installed in .venv. Install it with: .\.venv\Scripts\python.exe -m pip install pyinstaller"
}

if ($Clean) {
    if (Test-Path $WorkDir) {
        Remove-Item -Recurse -Force $WorkDir
    }
    $TargetOutDir = Join-Path $DistDir "smartreco-backend"
    if (Test-Path $TargetOutDir) {
        Remove-Item -Recurse -Force $TargetOutDir
    }
}

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $WorkDir | Out-Null

Write-Host "Building SmartReco AI standalone backend (--onedir)..." -ForegroundColor Cyan
& $PythonExe -m PyInstaller `
    --noconfirm `
    --distpath $DistDir `
    --workpath $WorkDir `
    $SpecFile

if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller build failed with exit code $LASTEXITCODE"
}

if (-not (Test-Path $OutputExe)) {
    throw "Expected executable was not produced at: $OutputExe"
}

Write-Host "Build succeeded: $OutputExe" -ForegroundColor Green
