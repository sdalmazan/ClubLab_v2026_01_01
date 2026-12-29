# ============================================================
# run-monday-sync.ps1 — Sincronización semanal (Lunes 02:00 AM)
# ============================================================
$ErrorActionPreference = "Continue"

$ProjectRoot = "C:\Users\dieci\ClubLab\v2027_01_02"
$LogDir = Join-Path $ProjectRoot "scripts\logs"
if (-not (Test-Path $LogDir)) {
  New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}
$LogFile = Join-Path $LogDir "monday-sync.log"

$Timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
"============================================================" | Out-File -FilePath $LogFile -Append -Encoding utf8
"[$Timestamp] Inicio sincronización semanal Tercera Grupo VIII (2026/2027)" | Out-File -FilePath $LogFile -Append -Encoding utf8

Set-Location $ProjectRoot

# Ejecutar scraper (mode: all omite los partidos ya guardados y sincroniza calendarios al final)
& npx.cmd tsx scripts/scrape-tercera.ts --season=2026/2027 --delay=3500 2>&1 | Tee-Object -FilePath $LogFile -Append
$ExitCode = $LASTEXITCODE

$EndTimestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
"[$EndTimestamp] Finalizado con código de salida: $ExitCode" | Out-File -FilePath $LogFile -Append -Encoding utf8
"============================================================" | Out-File -FilePath $LogFile -Append -Encoding utf8

exit $ExitCode
