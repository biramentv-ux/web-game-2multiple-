# Run one guarded OpenGame improvement without interacting with Unreal Editor.
$ErrorActionPreference = 'Stop'
# Resolve per-user winget installations even when the remote service still has
# a pre-install PATH. Never read or log GitHub credentials.
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath) { $env:Path += [IO.Path]::PathSeparator + $userPath }
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) { Write-Output 'SKIP: GitHub CLI not found; no worktree or engine changes.'; return }
# PowerShell 5.1 turns native stderr into terminating errors when
# ErrorActionPreference=Stop; temporarily suppress only this status probe.
$previousPreference = $ErrorActionPreference
try {
    $ErrorActionPreference = 'Continue'
    & $gh.Source auth status --hostname github.com 2>$null | Out-Null
    $authorized = ($LASTEXITCODE -eq 0)
} finally {
    $ErrorActionPreference = $previousPreference
}
if (-not $authorized) { Write-Output 'SKIP: GitHub login is not complete; no files changed.'; return }
$servers = @(Get-Process -Name 'llama-server' -ErrorAction SilentlyContinue)
if ($servers.Count -eq 0) { Write-Output 'SKIP: Unsloth has no active local model; no files changed.'; return }
$repo = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$launcher = Join-Path $env:USERPROFILE 'bin\dyrak-opengame.ps1'
if (-not (Test-Path -LiteralPath $launcher)) { throw "Local OpenGame launcher is not installed." }
if (-not (Test-Path -LiteralPath (Join-Path $repo 'scripts\opengame_agent.mjs'))) {
    throw "Dyrak Racing checkout not found."
}
$tracked = & git -C $repo status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0 -or $tracked) {
    throw "Main worktree has tracked edits or is unavailable; refusing unattended update."
}
& git -C $repo fetch --no-tags origin main
if ($LASTEXITCODE -ne 0) { throw "Unable to fetch main." }
& git -C $repo merge --ff-only origin/main
if ($LASTEXITCODE -ne 0) { throw "Fast-forward required; no rebase or reset performed." }

$old = [Environment]::GetEnvironmentVariable('OPENGAME_AUTO_PUBLISH', 'Process')
try {
    $env:OPENGAME_AUTO_PUBLISH = '1'
    & $launcher -Execute -Task "Improve one isolated Dyrak Racing graphics or UI feature. Preserve all real OSM/GPS locations, collisions, deterministic vehicle physics, controls and authoritative multiplayer behavior."
    if (-not $?) { throw "OpenGame launcher failed." }
} finally {
    [Environment]::SetEnvironmentVariable('OPENGAME_AUTO_PUBLISH', $old, 'Process')
}
