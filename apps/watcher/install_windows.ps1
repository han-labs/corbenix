<#
.SYNOPSIS
Installs or uninstalls the lightweight Corbenix Watchdog Daemon as a Windows Scheduled Task (no Admin required).

.EXAMPLE
powershell -ExecutionPolicy Bypass -File .\apps\watcher\install_windows.ps1
powershell -ExecutionPolicy Bypass -File .\apps\watcher\install_windows.ps1 -Uninstall
#>
[CmdletBinding()]
param(
    [switch]$Uninstall,
    [string]$ApiUrl = "http://localhost:8000",
    [string]$TokenEnvVar = "CORBENIX_API_TOKEN",
    [int]$IntervalSeconds = 15,
    [string]$TaskName = "CorbenixWatcherDaemon"
)

$ErrorActionPreference = "Stop"

if ($Uninstall) {
    $existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($null -eq $existing) {
        Write-Host "Scheduled Task '$TaskName' is not installed."
        exit 0
    }
    if ($existing.State -eq "Running") {
        Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    }
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    Write-Host "Uninstalled Scheduled Task '$TaskName'."
    exit 0
}

$watcherDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$daemonPath = Join-Path $watcherDir "daemon.py"
if (-not (Test-Path $daemonPath)) {
    throw "Cannot locate daemon.py at '$daemonPath'."
}

$pythonCmd = Get-Command python -ErrorAction Stop
$pythonExe = $pythonCmd.Source
$pythonwCandidate = Join-Path (Split-Path -Parent $pythonExe) "pythonw.exe"
$runnerExe = if (Test-Path $pythonwCandidate) { $pythonwCandidate } else { $pythonExe }

$corbenixLocalRoot = Join-Path $env:LOCALAPPDATA "Corbenix"
$logsDir = Join-Path $corbenixLocalRoot "logs"
$sessionsDir = Join-Path $corbenixLocalRoot "sessions"
New-Item -ItemType Directory -Path $logsDir -Force | Out-Null
New-Item -ItemType Directory -Path $sessionsDir -Force | Out-Null

# Persist API URL cleanly in User scope without copying secrets into Scheduled Task XML.
[Environment]::SetEnvironmentVariable("CORBENIX_API_URL", $ApiUrl.TrimEnd("/"), "User")

$userTokenValue = [Environment]::GetEnvironmentVariable($TokenEnvVar, "User")
$processTokenValue = [Environment]::GetEnvironmentVariable($TokenEnvVar, "Process")
if ([string]::IsNullOrWhiteSpace($userTokenValue) -and -not [string]::IsNullOrWhiteSpace($processTokenValue)) {
    [Environment]::SetEnvironmentVariable($TokenEnvVar, $processTokenValue.Trim(), "User")
    Write-Host "Copied '$TokenEnvVar' into Windows User environment scope for background logon sessions."
} elseif ([string]::IsNullOrWhiteSpace($userTokenValue)) {
    Write-Warning "User environment variable '$TokenEnvVar' is not set yet. Run `[Environment]::SetEnvironmentVariable('$TokenEnvVar', '<token>', 'User')` before expecting authenticated Watchdog uploads."
}

$argList = "`"$daemonPath`" --interval $IntervalSeconds --api-url `"$($ApiUrl.TrimEnd('/'))`""
$action = New-ScheduledTaskAction -Execute $runnerExe -Argument $argList -WorkingDirectory $watcherDir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 0) `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $TaskName

Write-Host "Installed and started Scheduled Task '$TaskName'."
Write-Host "  Runner : $runnerExe"
Write-Host "  Script : $daemonPath"
Write-Host "  Logs   : $(Join-Path $logsDir 'watcher.log')"
Write-Host "  States : $sessionsDir"
