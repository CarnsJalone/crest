<#
.SYNOPSIS
  Build the web app and run crest the way production does: one FastAPI process serving the
  compiled Angular app, with CREST_ENV=prod.

.DESCRIPTION
  1. Installs client packages if node_modules is missing (npm ci).
  2. Compiles the Angular app. `ng build` writes straight into the API's static dir
     (src/api/crest/spa, set in angular.json); the script checks that it landed there.
  3. Syncs the Python environment (uv sync) and starts uvicorn without --reload.

  Prod mode differs from dev: it refuses to start without a built web app, it never falls back to
  the example config (without your own config it runs with what is made in the app), and the
  service worker is active, so browser notifications can be tried on http://localhost:<Port>.
  Settings come from src/api/.env and CREST_* environment variables as usual.

.EXAMPLE
  ./.dev/prod-build.ps1
  ./.dev/prod-build.ps1 -Port 8080 -ListenAll    # reachable from other devices on your network
  ./.dev/prod-build.ps1 -SkipBuild               # reuse the last build
#>
[CmdletBinding()]
param(
    [int]$Port = 8000,
    # Listen on every network interface instead of this computer only.
    [switch]$ListenAll,
    # Start the API with the existing build.
    [switch]$SkipBuild,
    # Run `npm ci` even when node_modules exists.
    [switch]$CleanInstall
)

# Native tools (npm, uv, uvicorn) log to stderr; failures are caught by exit code in Invoke-Step,
# so a redirected log must not turn that stderr into a terminating error.
$ErrorActionPreference = 'Continue'
$root = Split-Path -Parent $PSScriptRoot
$client = Join-Path $root 'src/client'
$api = Join-Path $root 'src/api'
$spa = Join-Path $api 'crest/spa'

function Invoke-Step([string]$Title, [scriptblock]$Body) {
    Write-Host "`n==> $Title" -ForegroundColor Cyan
    & $Body
    if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) {
        throw "$Title failed (exit code $LASTEXITCODE)"
    }
}

foreach ($tool in 'npm', 'uv') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "$tool is not on PATH. See README.md, Local development."
    }
}

if (-not $SkipBuild) {
    Push-Location $client
    try {
        if ($CleanInstall -or -not (Test-Path 'node_modules')) {
            Invoke-Step 'Installing client packages (npm ci)' { npm ci }
        }
        Invoke-Step 'Compiling the web app (npm run build)' { npm run build }
    }
    finally {
        Pop-Location
    }
}

if (-not (Test-Path (Join-Path $spa 'index.html'))) {
    throw "No built web app in $spa. Run without -SkipBuild."
}
if (-not (Test-Path (Join-Path $spa 'ngsw-worker.js'))) {
    Write-Warning 'The build has no service worker (ngsw-worker.js): browser notifications will not work.'
}
Write-Host "Web app is in $spa" -ForegroundColor Green

Push-Location $api
try {
    Invoke-Step 'Syncing the Python environment (uv sync)' { uv sync }

    $bind = if ($ListenAll) { '0.0.0.0' } else { '127.0.0.1' }
    $previousEnv = $env:CREST_ENV
    $env:CREST_ENV = 'prod'
    Write-Host "`n==> Starting crest in prod mode on http://localhost:$Port (Ctrl+C to stop)" -ForegroundColor Cyan
    $subjectInEnvFile = (Test-Path '.env') -and (Select-String -Path '.env' -Pattern '^\s*CREST_VAPID_SUBJECT=\S' -Quiet)
    if (-not $env:CREST_VAPID_SUBJECT -and -not $subjectInEnvFile) {
        Write-Host '    Browser notifications are off until CREST_VAPID_SUBJECT is set.' -ForegroundColor Yellow
        Write-Host '    In the app: Settings > Integrations > Setup and troubleshooting.' -ForegroundColor Yellow
    }
    uv run uvicorn crest.main:create_app --factory --host $bind --port $Port --proxy-headers
}
finally {
    if ($null -ne $previousEnv) { $env:CREST_ENV = $previousEnv } else { Remove-Item Env:CREST_ENV -ErrorAction SilentlyContinue }
    Pop-Location
}
