$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$cfgPath = Join-Path $env:USERPROFILE 'Organized\Projects\trmnl-inker\calendar-config.json'
if (-not (Test-Path $cfgPath)) { throw "Missing $cfgPath" }
$cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json
$arr = @($cfg.calendars | ForEach-Object { @{ name = $_.name; url = $_.icsUrl } })
$env:ICS_URLS_JSON = ($arr | ConvertTo-Json -Compress)
$env:RENDER_UPLOAD = 'wrangler'
$env:R2_BUCKET = 'trmnl-nook'
$env:Path = "C:\Program Files\nodejs;$env:Path"

npm run render
