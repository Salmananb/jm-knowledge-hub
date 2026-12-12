<#
.SYNOPSIS
    Idempotent OfficeMCP setup for OpenCode on Windows.
.DESCRIPTION
    Installs uv if needed, creates a work folder on an existing drive, registers
    the OfficeMCP stdio server in OpenCode's config, and smoke-tests the server.
    The order of the CLI arguments is deliberate: officemcp treats its first
    argument as the transport, so "stdio" must come before "--folder".
#>
[CmdletBinding()]
param(
    [string]$Folder = (Join-Path $env:USERPROFILE 'OfficeMCP'),
    [ValidateSet('Global', 'Project')][string]$Scope = 'Global'
)

$ErrorActionPreference = 'Stop'

function Write-Step($message) {
    Write-Host "`n==> $message" -ForegroundColor Cyan
}

# 1. Resolve the OpenCode config path.
if ($Scope -eq 'Global') {
    $configPath = Join-Path $env:USERPROFILE '.config\opencode\opencode.json'
} else {
    $configPath = Join-Path (Get-Location).Path 'opencode.json'
}
Write-Step "OpenCode config: $configPath"

# 2. Make sure uvx exists.
Write-Step 'Checking for uv / uvx...'
$uvx = (Get-Command uvx -ErrorAction SilentlyContinue).Source
if (-not $uvx) {
    $fallback = Join-Path $env:USERPROFILE '.local\bin\uvx.exe'
    if (Test-Path $fallback) { $uvx = $fallback }
}
if (-not $uvx) {
    Write-Step 'uv not found. Installing it with the official installer...'
    powershell -NoProfile -ExecutionPolicy ByPass -Command 'irm https://astral.sh/uv/install.ps1 | iex'
    $env:PATH = "$env:USERPROFILE\.local\bin;$env:PATH"
    $uvx = (Get-Command uvx -ErrorAction SilentlyContinue).Source
    if (-not $uvx) {
        $fallback = Join-Path $env:USERPROFILE '.local\bin\uvx.exe'
        if (Test-Path $fallback) { $uvx = $fallback }
    }
    if (-not $uvx) {
        throw 'Could not find uvx after installation. Install uv manually from https://docs.astral.sh/uv/getting-started/installation/'
    }
}
$uvx = (Resolve-Path $uvx).Path
Write-Host "    uvx: $uvx"

# 3. Create the work folder, but fail early if the drive is missing.
Write-Step "Preparing work folder: $Folder"
$drive = Split-Path -Qualifier $Folder
if ($drive -and -not (Test-Path $drive)) {
    throw "Drive $drive does not exist. Re-run with -Folder on an existing drive, e.g. -Folder (Join-Path `$env:USERPROFILE 'OfficeMCP')."
}
New-Item -ItemType Directory -Force -Path $Folder | Out-Null
$folderResolved = (Resolve-Path $Folder).Path
Write-Host "    folder: $folderResolved"

# 4. Read (or bootstrap) the config as a JSON object, preserving other settings.
Write-Step 'Updating mcp.servers.OfficeMCP...'
if (-not (Test-Path $configPath)) {
    New-Item -ItemType Directory -Force -Path (Split-Path $configPath) | Out-Null
    $bootstrap = @{
        '$schema' = 'https://opencode.ai/config.json'
        mcp       = @{ servers = @{} }
    } | ConvertTo-Json -Depth 10
    [System.IO.File]::WriteAllText($configPath, $bootstrap, [System.Text.UTF8Encoding]::new($false))
}

$raw = Get-Content -Raw -Path $configPath
try {
    $config = $raw | ConvertFrom-Json
} catch {
    throw "Cannot parse $configPath as JSON. Fix its syntax (and remove any comments), then re-run. Original error: $($_.Exception.Message)"
}

if (-not $config.mcp) {
    $config | Add-Member -NotePropertyName 'mcp' -NotePropertyValue ([pscustomobject]@{ servers = [pscustomobject]@{} }) -Force
} elseif (-not $config.mcp.servers) {
    $config.mcp | Add-Member -NotePropertyName 'servers' -NotePropertyValue ([pscustomobject]@{}) -Force
}

$entry = [pscustomobject]@{
    type     = 'local'
    protocol = '2026-07-28'
    command  = @($uvx, 'officemcp', 'stdio', '--folder', $folderResolved)
}
$config.mcp.servers | Add-Member -NotePropertyName 'OfficeMCP' -NotePropertyValue $entry -Force

$json = $config | ConvertTo-Json -Depth 50
[System.IO.File]::WriteAllText($configPath, $json, [System.Text.UTF8Encoding]::new($false))
Write-Host '    config written.'

# 5. Smoke-test that the package starts in stdio mode with our folder.
Write-Step 'Smoke-testing the OfficeMCP server...'
# Native stderr is turned into ErrorRecords by PowerShell; Stop would abort the
# script on the server's normal startup chatter, so relax it just for this call.
$previousPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
try {
    $output = '' | & $uvx officemcp stdio --folder $folderResolved 2>&1 | Out-String
} finally {
    $ErrorActionPreference = $previousPreference
}
if ($output -match 'stdio mode' -or $output -match 'Starting MCP server') {
    Write-Host '    server started successfully.' -ForegroundColor Green
} else {
    Write-Warning 'Server did not report a clean startup. Output was:'
    Write-Host $output
}

Write-Host "`nDone. OpenCode reloads config automatically; check with /mcps." -ForegroundColor Green
Write-Host "Config: $configPath"
Write-Host "Work folder: $folderResolved"
