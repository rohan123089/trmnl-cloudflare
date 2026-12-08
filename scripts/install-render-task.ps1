# Local fallback: render faces hourly while this PC is on (Cloudflare Worker still serves overnight).
# True laptop-off updates need GitHub Actions + CLOUDFLARE_API_TOKEN.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Cmd = Join-Path $Root 'scripts\run-render.cmd'
$XmlPath = Join-Path $Root 'scripts\trmnl-render-hourly.xml'

@'
@echo off
cd /d "%~dp0.."
set RENDER_UPLOAD=wrangler
set R2_BUCKET=trmnl-nook
REM ICS_URLS_JSON is read from calendar-config.json by run-render.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-render.ps1"
'@ | Set-Content -Path $Cmd -Encoding ASCII

$xml = @"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Render TRMNL Cloudflare faces to R2 (hourly while PC on)</Description>
  </RegistrationInfo>
  <Triggers>
    <TimeTrigger>
      <Repetition>
        <Interval>PT1H</Interval>
        <StopAtDurationEnd>false</StopAtDurationEnd>
      </Repetition>
      <StartBoundary>2026-12-08T10:00:00</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
    <LogonTrigger>
      <Enabled>true</Enabled>
    </LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <ExecutionTimeLimit>PT10M</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>$Cmd</Command>
    </Exec>
  </Actions>
</Task>
"@
Set-Content -Path $XmlPath -Value $xml -Encoding Unicode
schtasks /Create /TN "trmnl-cloudflare-render" /XML $XmlPath /F
Write-Host "Installed scheduled task trmnl-cloudflare-render"
