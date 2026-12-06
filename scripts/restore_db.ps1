[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,
    [switch]$Force,
    [string]$Service = "postgres",
    [string]$DbUser = "",
    [string]$DbName = "",
    [string]$ApiHealthUrl = "http://localhost:8000/api/v1/health"
)

$ErrorActionPreference = "Stop"

function Read-DotEnvValue {
    param([string]$Path, [string]$Key)
    if (-not (Test-Path -LiteralPath $Path)) {
        return ""
    }
    foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
        $trimmed = $line.Trim()
        if (-not $trimmed -or $trimmed.StartsWith("#")) {
            continue
        }
        $idx = $trimmed.IndexOf("=")
        if ($idx -le 0) {
            continue
        }
        $name = $trimmed.Substring(0, $idx).Trim()
        if ($name -eq $Key) {
            return $trimmed.Substring($idx + 1).Trim().Trim('"').Trim("'")
        }
    }
    return ""
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$DotEnvPath = Join-Path $RepoRoot ".env"

$ResolvedBackup = if ([System.IO.Path]::IsPathRooted($BackupFile)) {
    $BackupFile
} else {
    Join-Path $RepoRoot $BackupFile
}

if (-not (Test-Path -LiteralPath $ResolvedBackup)) {
    throw "Backup file not found: $ResolvedBackup"
}
if ((Get-Item -LiteralPath $ResolvedBackup).Length -le 0) {
    throw "Backup file is empty: $ResolvedBackup"
}

if (-not $DbUser) {
    $DbUser = $env:POSTGRES_USER
    if (-not $DbUser) { $DbUser = Read-DotEnvValue -Path $DotEnvPath -Key "POSTGRES_USER" }
    if (-not $DbUser) { $DbUser = "corbenix" }
}
if (-not $DbName) {
    $DbName = $env:POSTGRES_DB
    if (-not $DbName) { $DbName = Read-DotEnvValue -Path $DotEnvPath -Key "POSTGRES_DB" }
    if (-not $DbName) { $DbName = "corbenix" }
}

if (-not $Force) {
    Write-Warning "This will DROP and REPLACE database objects in '$DbName' from '$ResolvedBackup'."
    $confirm = Read-Host "Type RESTORE to continue"
    if ($confirm -ne "RESTORE") {
        Write-Host "[corbenix-restore] Aborted by user."
        exit 1
    }
}

Push-Location $RepoRoot
try {
    $running = @(docker compose ps --status running --services 2>$null)
    if ($running -notcontains $Service) {
        throw "Docker Compose service '$Service' is not running. Start it with: docker compose up -d $Service"
    }

    $containerTmp = "/tmp/corbenix_pg_restore.sql"
    Write-Host "[corbenix-restore] Copying '$ResolvedBackup' into container '$Service'..."
    docker compose cp "$ResolvedBackup" "${Service}:${containerTmp}"
    if ($LASTEXITCODE -ne 0) {
        throw "docker compose cp failed with code $LASTEXITCODE."
    }

    try {
        Write-Host "[corbenix-restore] Executing psql restore against '$DbName'..."
        docker compose exec -T $Service psql -v ON_ERROR_STOP=1 -U $DbUser -d $DbName -f $containerTmp
        if ($LASTEXITCODE -ne 0) {
            throw "psql restore failed with code $LASTEXITCODE."
        }
    }
    finally {
        docker compose exec -T $Service rm -f $containerTmp | Out-Null
    }

    Write-Host "[corbenix-restore] Verifying restored Alembic revision and core table counts..."
    $verifySql = @"
SELECT 'alembic_version' AS table_name, count(*) AS rows FROM alembic_version
UNION ALL SELECT 'tasks', count(*) FROM tasks
UNION ALL SELECT 'inbox_raw', count(*) FROM inbox_raw
UNION ALL SELECT 'context_items', count(*) FROM context_items
UNION ALL SELECT 'pending_approvals', count(*) FROM pending_approvals
UNION ALL SELECT 'digest_items', count(*) FROM digest_items;
"@
    docker compose exec -T $Service psql -U $DbUser -d $DbName -c $verifySql
    if ($LASTEXITCODE -ne 0) {
        throw "Post-restore verification query failed with code $LASTEXITCODE."
    }

    if ($ApiHealthUrl) {
        try {
            $health = Invoke-RestMethod -Uri $ApiHealthUrl -Method Get -TimeoutSec 5
            Write-Host ("[corbenix-restore] API health check: status={0}, db={1}, pgvector={2}" -f $health.status, $health.db, $health.pgvector)
        }
        catch {
            Write-Warning ("API health endpoint unreachable at {0} ({1}). If 'api' service is stopped, start with 'docker compose up -d api'." -f $ApiHealthUrl, $_.Exception.Message)
        }
    }

    Write-Host "[corbenix-restore] Restore and verification completed."
}
finally {
    Pop-Location
}
