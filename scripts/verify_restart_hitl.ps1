<#
.SYNOPSIS
    Proves Corbenix HITL LangGraph AsyncPostgresSaver checkpoint durability across a real `docker compose restart api`.
.DESCRIPTION
    1. Verifies `/api/v1/health` HTTP 200.
    2. Creates a disposable test task via `POST /api/v1/tasks`.
    3. Captures an explicit reschedule request via `POST /api/v1/inbox/capture`, pausing at LangGraph `interrupt()`.
    4. Runs `docker compose restart api` from host PowerShell and waits for `/api/v1/health` HTTP 200.
    5. Confirms pending approval survives restart, resolves it once (HTTP 200), confirms task `due_at` mutated,
       and verifies a duplicate resolve tap is rejected idempotently with HTTP 409.
    6. Cleans up disposable verification rows so PostgreSQL stays clean.
#>

[CmdletBinding()]
param()

$ErrorActionPreference = "Stop"

function Read-DotEnv {
    param([string]$Path)
    $map = @{}
    if (-not (Test-Path $Path)) { return $map }
    foreach ($rawLine in (Get-Content -Path $Path -Encoding UTF8)) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith("#") -or -not $line.Contains("=")) { continue }
        $parts = $line.Split("=", 2)
        $k = $parts[0].Trim()
        $v = $parts[1].Trim().Trim('"').Trim("'")
        $map[$k] = $v
    }
    return $map
}

function Invoke-JsonApi {
    param(
        [string]$Method,
        [string]$Uri,
        [hashtable]$Headers,
        [object]$Body = $null
    )
    $params = @{
        Method      = $Method
        Uri         = $Uri
        Headers     = $Headers
        ContentType = "application/json; charset=utf-8"
        TimeoutSec  = 20
    }
    if ($null -ne $Body) {
        $jsonStr = $Body | ConvertTo-Json -Depth 6 -Compress
        $params["Body"] = [System.Text.Encoding]::UTF8.GetBytes($jsonStr)
    }
    return Invoke-RestMethod @params
}

$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Push-Location $RepoRoot
$taskId = $null
$rawId = $null
$approvalId = $null

try {
    $envMap = Read-DotEnv (Join-Path $RepoRoot ".env")
    $token = if ($env:CORBENIX_API_TOKEN) { $env:CORBENIX_API_TOKEN } elseif ($envMap["CORBENIX_API_TOKEN"]) { $envMap["CORBENIX_API_TOKEN"] } else { "change-me-local-dev-token" }
    $apiPort = if ($env:API_PORT) { $env:API_PORT } elseif ($envMap["API_PORT"]) { $envMap["API_PORT"] } else { "8000" }
    $defaultUserId = if ($env:CORBENIX_DEFAULT_USER_ID) { $env:CORBENIX_DEFAULT_USER_ID } elseif ($envMap["CORBENIX_DEFAULT_USER_ID"]) { $envMap["CORBENIX_DEFAULT_USER_ID"] } else { "00000000-0000-0000-0000-000000000001" }
    $baseUrl = "http://localhost:$apiPort"
    $headers = @{ Authorization = "Bearer $token" }

    Write-Host "[1/7] Checking API health at $baseUrl/api/v1/health..."
    $health = Invoke-RestMethod -Method GET -Uri "$baseUrl/api/v1/health" -TimeoutSec 10
    if ($health.status -ne "ok") {
        throw "API health not ok: $($health | ConvertTo-Json -Compress)"
    }
    Write-Host "  OK (version=$($health.version), pgvector=$($health.pgvector))"

    $stamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    $taskTitle = "Kiem tra khoi dong lai HITL $stamp"
    Write-Host "[2/7] Creating target task '$taskTitle'..."
    $createdTask = Invoke-JsonApi -Method POST -Uri "$baseUrl/api/v1/tasks" -Headers $headers -Body @{
        title        = $taskTitle
        life_area    = "work"
        is_important = $true
    }
    $taskId = [string]$createdTask.id
    if (-not $taskId) { throw "Created task did not return an ID." }
    if ($null -ne $createdTask.due_at) { throw "Expected initial due_at to be null." }
    Write-Host "  Created task id=$taskId"

    Write-Host "[3/7] Triggering LangGraph interrupt() reschedule via POST /api/v1/inbox/capture..."
    $capture = Invoke-JsonApi -Method POST -Uri "$baseUrl/api/v1/inbox/capture" -Headers $headers -Body @{
        text           = "Dời hạn việc $taskTitle sang ngày mai lúc 17:00"
        source_channel = "web"
    }
    $rawId = [string]$capture.raw_id
    if (-not $capture.pending_approval_ids -or $capture.pending_approval_ids.Count -lt 1) {
        throw "Expected >=1 pending_approval_ids from HITL reschedule capture, got: $($capture | ConvertTo-Json -Compress)"
    }
    $approvalId = [string]$capture.pending_approval_ids[0]
    Write-Host "  Paused cleanly! approval_id=$approvalId, raw_id=$rawId"

    Write-Host "[4/7] Executing real host-shell 'docker compose restart api'..."
    & docker compose restart api
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose restart api failed with exit code $LASTEXITCODE"
    }

    Write-Host "[5/7] Waiting for API health HTTP 200 after restart..."
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        try {
            $postRestartHealth = Invoke-RestMethod -Method GET -Uri "$baseUrl/api/v1/health" -TimeoutSec 3
            if ($postRestartHealth.status -eq "ok") {
                $ready = $true
                break
            }
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    if (-not $ready) {
        throw "API failed to become healthy within 30s after docker compose restart api."
    }

    $pendingList = Invoke-JsonApi -Method GET -Uri "$baseUrl/api/v1/approvals" -Headers $headers
    $survived = $pendingList | Where-Object { [string]$_.id -eq $approvalId -and $_.status -eq "pending" }
    if (-not $survived) {
        throw "Approval $approvalId was NOT found pending after API container restart."
    }
    Write-Host "  Confirmed approval $approvalId survived container restart!"

    Write-Host "[6/7] Resolving approval once (approved) and checking task mutation..."
    $resolved = Invoke-JsonApi -Method POST -Uri "$baseUrl/api/v1/approvals/$approvalId/resolve" -Headers $headers -Body @{
        decision = "approved"
        source   = "web"
    }
    if ($resolved.status -ne "approved") {
        throw "Expected status 'approved', got '$($resolved.status)'."
    }

    $updatedTask = Invoke-JsonApi -Method GET -Uri "$baseUrl/api/v1/tasks/$taskId" -Headers $headers
    if (-not $updatedTask.due_at) {
        throw "Task $taskId due_at was NOT updated after HITL approval resume across restart."
    }
    Write-Host "  Verified mutation executed once: new due_at=$($updatedTask.due_at)"

    Write-Host "[7/7] Checking duplicate-tap idempotency (expect HTTP 409)..."
    $dupStatus = $null
    try {
        $null = Invoke-JsonApi -Method POST -Uri "$baseUrl/api/v1/approvals/$approvalId/resolve" -Headers $headers -Body @{
            decision = "approved"
            source   = "web"
        }
        throw "Duplicate approval tap unexpectedly returned 200 instead of 409 Conflict."
    } catch {
        $resp = $_.Exception.Response
        if ($null -ne $resp) {
            $dupStatus = [int]$resp.StatusCode
        } elseif ($_.ErrorDetails -and $_.ErrorDetails.Message) {
            throw "Unexpected error details on duplicate tap: $($_.ErrorDetails.Message)"
        } else {
            throw
        }
    }
    if ($dupStatus -ne 409) {
        throw "Expected HTTP 409 on duplicate tap, got HTTP $dupStatus."
    }
    Write-Host "  Duplicate tap rejected cleanly with HTTP 409 Conflict!"
    Write-Host ""
    Write-Host "PASS: Real restart HITL checkpoint persistence & atomic idempotency verified."
}
finally {
    Write-Host "Cleaning up disposable restart-verification records..."
    if ($taskId -and $headers -and $baseUrl) {
        try {
            Invoke-RestMethod -Method DELETE -Uri "$baseUrl/api/v1/tasks/$taskId" -Headers $headers -TimeoutSec 10 | Out-Null
        } catch {
            # Continue to SQL cleanup fallback below
        }
    }
    if ($approvalId -or $rawId -or $taskId) {
        $clauses = @()
        if ($approvalId) { $clauses += "DELETE FROM pending_approvals WHERE id = '$approvalId';" }
        if ($taskId) { $clauses += "DELETE FROM tasks WHERE id = '$taskId';" }
        if ($rawId) {
            $clauses += "DELETE FROM context_items WHERE raw_inbox_id = '$rawId';"
            $clauses += "DELETE FROM inbox_raw WHERE id = '$rawId';"
        }
        $clauses += "DELETE FROM agent_traces WHERE user_id = '$defaultUserId' AND graph_name = 'inbox_capture' AND created_at > now() - interval '5 minutes';"
        $clauses += "DELETE FROM llm_usage_logs WHERE user_id = '$defaultUserId' AND created_at > now() - interval '5 minutes';"
        $sql = $clauses -join " "
        & docker compose exec -T postgres psql -U corbenix -d corbenix -c $sql | Out-Null
    }
    Pop-Location
}
