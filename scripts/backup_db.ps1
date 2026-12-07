[CmdletBinding()]
param(
    [string]$OutFile = "",
    [string]$Service = "postgres",
    [string]$DbUser = "",
    [string]$DbName = ""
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

if (-not $OutFile) {
    $stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")
    $OutFile = Join-Path $RepoRoot ("data/backups/corbenix_backup_{0}.sql" -f $stamp)
} elseif (-not [System.IO.Path]::IsPathRooted($OutFile)) {
    $OutFile = Join-Path $RepoRoot $OutFile
}

$OutDir = Split-Path -Parent $OutFile
if ($OutDir -and -not (Test-Path -LiteralPath $OutDir)) {
    New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
}

Push-Location $RepoRoot
try {
    $running = @(docker compose ps --status running --services 2>$null)
    if ($running -notcontains $Service) {
        throw "Docker Compose service '$Service' is not running. Start it with: docker compose up -d $Service"
    }

    $containerTmp = "/tmp/corbenix_pg_backup.sql"
    Write-Host "[corbenix-backup] Running pg_dump (--clean --if-exists) on '$DbName'..."
    docker compose exec -T $Service pg_dump `
        -U $DbUser `
        -d $DbName `
        --clean `
        --if-exists `
        --no-owner `
        --no-privileges `
        -f $containerTmp
    if ($LASTEXITCODE -ne 0) {
        throw "pg_dump exited with code $LASTEXITCODE."
    }

    try {
        docker compose cp "${Service}:${containerTmp}" "$OutFile"
        if ($LASTEXITCODE -ne 0) {
            throw "docker compose cp failed with code $LASTEXITCODE."
        }
    }
    finally {
        docker compose exec -T $Service rm -f $containerTmp | Out-Null
    }

    if (-not (Test-Path -LiteralPath $OutFile)) {
        throw "Expected backup file was not created: $OutFile"
    }
    $item = Get-Item -LiteralPath $OutFile
    if ($item.Length -le 0) {
        throw "Created backup file is empty: $OutFile"
    }

    $tableCount = (Select-String -LiteralPath $OutFile -Pattern "^CREATE TABLE " -AllMatches).Count
    Write-Host ("[corbenix-backup] Success: {0} ({1:N0} bytes, {2} CREATE TABLE statements)" -f $OutFile, $item.Length, $tableCount)
}
finally {
    Pop-Location
}
