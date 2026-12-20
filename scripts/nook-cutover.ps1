# Point the Nook TRMNL client at Cloudflare (USB storage must be OFF; ADB authorized).
$ErrorActionPreference = 'Stop'
$Adb = Join-Path $env:LOCALAPPDATA 'Android\Sdk\platform-tools\adb.exe'
if (-not (Test-Path $Adb)) { throw "adb not found at $Adb" }

$Root = Split-Path -Parent $PSScriptRoot
$TokenFile = Join-Path $Root '.generated-device-token.txt'
if (-not (Test-Path $TokenFile)) { throw "Missing $TokenFile — redeploy secrets / save DEVICE_API_TOKEN" }
$Token = (Get-Content $TokenFile -Raw).Trim()
$ApiBase = 'https://trmnl-nook.rohan-kula.workers.dev/api'
$Pkg = 'com.bpmct.trmnl_nook_simple_touch'
$Prefs = '/data/data/com.bpmct.trmnl_nook_simple_touch/shared_prefs/trmnl_prefs.xml'

$devices = & $Adb devices | Select-String -Pattern "`tdevice$"
if (-not $devices) { throw 'No ADB device. Eject USB storage on the Nook, enable ADB, reconnect.' }

Write-Host "Writing TRMNL prefs → $ApiBase"
& $Adb shell "su -c 'cat > $Prefs <<EOF
<?xml version=\"1.0\" encoding=\"utf-8\" standalone=\"yes\" ?>
<map>
  <string name=\"api_base_url\">$ApiBase</string>
  <string name=\"api_token\">$Token</string>
  <boolean name=\"allow_http\" value=\"false\" />
  <boolean name=\"allow_sleep\" value=\"true\" />
  <boolean name=\"super_sleep\" value=\"true\" />
</map>
EOF'"

Write-Host 'Current prefs grep:'
& $Adb shell "su -c `"grep -E 'api_base_url|allow_http|api_token' $Prefs`""
Write-Host 'Open TRMNL once on the Nook to force a refresh.'
Write-Host 'Phone app: https://trmnl-nook.rohan-kula.workers.dev/app'
Write-Host 'If the Nook never shows a picture, it may not support this HTTPS connection (old TLS). See README > If the Nook cannot connect.'
