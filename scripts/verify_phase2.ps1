<#
.SYNOPSIS
Verify Corbenix Phase 2 (Watchdog + MCP + Docker RSS budget) end-to-end against local stack.
#>
[CmdletBinding()]
param(
    [string]$ApiUrl = "http://localhost:8000",
    [string]$Token = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot

function Get-CorbenixToken {
    param([string]$OverrideToken, [string]$EnvPath)
    if (-not [string]::IsNullOrWhiteSpace($OverrideToken)) {
        return $OverrideToken.Trim()
    }
    if (-not [string]::IsNullOrWhiteSpace($env:CORBENIX_API_TOKEN)) {
        return $env:CORBENIX_API_TOKEN.Trim()
    }
    if (Test-Path $EnvPath) {
        foreach ($line in Get-Content $EnvPath) {
            $trimmed = $line.Trim()
            if ($trimmed -match "^CORBENIX_API_TOKEN=(.+)$") {
                return $Matches[1].Trim().Trim('"').Trim("'")
            }
        }
    }
    return "change-me-local-dev-token"
}

function Convert-MemToMiB {
    param([string]$TokenStr)
    if ($TokenStr -match "^([0-9]+(?:\.[0-9]+)?)\s*([KMG]i?B|B)$") {
        $val = [double]$Matches[1]
        $unit = $Matches[2]
        switch -Regex ($unit) {
            "^B$"      { return $val / 1048576.0 }
            "^Ki?B$"   { return $val / 1024.0 }
            "^Mi?B$"   { return $val }
            "^Gi?B$"   { return $val * 1024.0 }
            default    { throw "Unknown memory unit: $unit" }
        }
    }
    throw "Unable to parse memory usage string: $TokenStr"
}

$ResolvedToken = Get-CorbenixToken -OverrideToken $Token -EnvPath (Join-Path $RepoRoot ".env")
$Headers = @{
    "Authorization" = "Bearer $ResolvedToken"
    "Content-Type"  = "application/json"
}

Write-Host "==> [1/4] Checking Windows Watcher daemon RSS budget (< 30 MB)..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
    $HealthRaw = & python apps/watcher/daemon.py --health-check
    if ($LASTEXITCODE -ne 0) { throw "daemon.py --health-check failed with exit $LASTEXITCODE" }
    $HealthJson = $HealthRaw | ConvertFrom-Json
    if (-not $HealthJson.ok -or [double]$HealthJson.rss_mb -ge 30.0) {
        throw "Watcher RSS budget exceeded: $($HealthJson.rss_mb) MB (limit 30.0 MB)"
    }
    Write-Host ("    OK: Watcher PID={0}, RSS={1} MB (< 30 MB)" -f $HealthJson.pid, $HealthJson.rss_mb)

    Write-Host "==> [2/4] Verifying live hook_bridge.py --strict -> Watchdog API -> clean dismiss..." -ForegroundColor Cyan
    $SmokeSessionKey = "verify-p2-" + ([Guid]::NewGuid().ToString("N").Substring(0, 8))
    try {
        $HookInput = '{"tool_name":"codex","summary":"Phase 2 live smoke check"}'
        $HookInput | & python apps/watcher/hook_bridge.py --tool codex --session $SmokeSessionKey --project corbenix --status waiting_approval --api-url $ApiUrl --token $ResolvedToken --strict
        if ($LASTEXITCODE -ne 0) { throw "hook_bridge.py --strict failed with exit $LASTEXITCODE" }

        $WatchdogState = Invoke-RestMethod -Method Get -Uri "$ApiUrl/api/v1/watchdog/sessions" -Headers $Headers
        if ($WatchdogState.mode -ne "active") {
            throw "Expected Watchdog mode 'active', got '$($WatchdogState.mode)'"
        }
        $Matched = $WatchdogState.sessions | Where-Object { $_.session_key -eq $SmokeSessionKey } | Select-Object -First 1
        if (-not $Matched -or $Matched.status -ne "waiting_approval") {
            throw "Smoke session '$SmokeSessionKey' missing or wrong status in Watchdog API"
        }
        Write-Host ("    OK: Active session recorded via hook_bridge ({0}, status={1})" -f $SmokeSessionKey, $Matched.status)
    }
    finally {
        try {
            $DelOut = Invoke-RestMethod -Method Delete -Uri "$ApiUrl/api/v1/watchdog/sessions/$SmokeSessionKey" -Headers $Headers
            if ($DelOut.deleted) {
                Write-Host ("    Cleanup: Dismissed smoke session {0}" -f $SmokeSessionKey)
            }
        }
        catch {
            Write-Warning ("Could not dismiss smoke session {0}: {1}" -f $SmokeSessionKey, $_)
        }
        $LocalStateFile = Join-Path $env:LOCALAPPDATA "Corbenix\watcher\sessions\$SmokeSessionKey.json"
        if (Test-Path $LocalStateFile) {
            Remove-Item -Path $LocalStateFile -Force -ErrorAction SilentlyContinue
        }
    }

    Write-Host "==> [3/4] Verifying live MCP Streamable HTTP RPC & Registry..." -ForegroundColor Cyan
    $ServersRes = Invoke-RestMethod -Method Get -Uri "$ApiUrl/api/v1/mcp/servers" -Headers $Headers
    if ($ServersRes.config_path -ne "/app/mcp_servers.json") {
        throw "Expected mcp config_path '/app/mcp_servers.json', got '$($ServersRes.config_path)'"
    }

    $InitBody = @{ jsonrpc = "2.0"; id = 1; method = "initialize"; params = @{} } | ConvertTo-Json -Compress
    $InitRes = Invoke-RestMethod -Method Post -Uri "$ApiUrl/api/v1/mcp" -Headers $Headers -Body ([System.Text.Encoding]::UTF8.GetBytes($InitBody))
    if ($InitRes.result.protocolVersion -ne "2025-03-26") {
        throw "Unexpected MCP protocolVersion: $($InitRes.result.protocolVersion)"
    }

    $ToolsBody = @{ jsonrpc = "2.0"; id = 2; method = "tools/list"; params = @{} } | ConvertTo-Json -Compress
    $ToolsRes = Invoke-RestMethod -Method Post -Uri "$ApiUrl/api/v1/mcp" -Headers $Headers -Body ([System.Text.Encoding]::UTF8.GetBytes($ToolsBody))
    if ($ToolsRes.result.tools.Count -lt 5) {
        throw "Expected >= 5 MCP tools, got $($ToolsRes.result.tools.Count)"
    }

    $CallBody = @{
        jsonrpc = "2.0"
        id      = 3
        method  = "tools/call"
        params  = @{
            name      = "list_tier1_tasks"
            arguments = @{ include_alerts = $true }
        }
    } | ConvertTo-Json -Depth 5 -Compress
    $CallRes = Invoke-RestMethod -Method Post -Uri "$ApiUrl/api/v1/mcp" -Headers $Headers -Body ([System.Text.Encoding]::UTF8.GetBytes($CallBody))
    if ($CallRes.result.isError) {
        throw "MCP list_tier1_tasks returned isError=true"
    }
    Write-Host ("    OK: MCP server ready ({0} tools, config={1}, open_total={2})" -f $ToolsRes.result.tools.Count, $ServersRes.config_path, $CallRes.result.structuredContent.open_total)

    Write-Host "==> [4/4] Checking Docker stack total RSS (<= 1228.8 MiB / 1.2 GB)..." -ForegroundColor Cyan
    $StatsLines = & docker stats --no-stream --format "{{.Name}}|{{.MemUsage}}" corbenix-postgres corbenix-api corbenix-web
    if ($LASTEXITCODE -ne 0) { throw "docker stats failed with exit $LASTEXITCODE" }
    $TotalMiB = 0.0
    foreach ($line in $StatsLines) {
        $parts = $line.Split("|")
        if ($parts.Length -eq 2) {
            $containerName = $parts[0].Trim()
            $usedPart = $parts[1].Split("/")[0].Trim()
            $mib = Convert-MemToMiB -TokenStr $usedPart
            $TotalMiB += $mib
            Write-Host ("    - {0}: {1:N2} MiB ({2})" -f $containerName, $mib, $usedPart)
        }
    }
    if ($TotalMiB -gt 1228.8) {
        throw ("Docker stack total RSS {0:N2} MiB exceeds 1228.8 MiB (1.2 GB) budget!" -f $TotalMiB)
    }
    Write-Host ("    OK: Total Corbenix Docker RSS = {0:N2} MiB (<= 1228.8 MiB)" -f $TotalMiB)
    Write-Host "ALL PHASE 2 CHECKS PASSED!" -ForegroundColor Green
}
finally {
    Pop-Location
}
