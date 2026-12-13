<#
  Install hourly OpenGame visual-only development stages for the signed-in user.
  Unreal Editor and the live racing process are never controlled by this task.
  Requires GitHub CLI (gh), local Unsloth API, OpenGame and existing
  %USERPROFILE%\bin\dyrak-opengame.ps1. No credentials are embedded in the task.
#>
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
$taskName = 'Dyrak-OpenGame-Guarded-Publish'
if ($Remove) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Output "Removed task $taskName"
    return
}
$script = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'Run-OpenGameCycle.ps1'))
$launcher = Join-Path $env:USERPROFILE 'bin\dyrak-opengame.ps1'
if (-not (Test-Path -LiteralPath $script)) { throw "Cycle script missing." }
if (-not (Test-Path -LiteralPath $launcher)) { throw "Local OpenGame launcher is not installed." }
# Refresh PATH to discover user-scope winget packages installed after the
# Desktop Commander Remote service was launched.
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if ($userPath) { $env:Path += [IO.Path]::PathSeparator + $userPath }
$gh = Get-Command gh -ErrorAction SilentlyContinue
if (-not $gh) { throw "GitHub CLI (gh) is missing." }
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
if (-not $authorized) {
    Write-Warning 'GitHub authorization pending. Installed task will exit safely until gh login succeeds.'
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "' + $script + '"')
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 3)
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Output "Registered $taskName for $identity; one stage per hour, no overlapping stages."
Write-Output "Uninstall with: powershell -File $PSCommandPath -Remove"
