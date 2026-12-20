# Runs the relay at every logon (Windows). Run once in PowerShell:  .\relay\install-windows.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$Node = (Get-Command node -ErrorAction Stop).Source
if (-not (Test-Path "$PSScriptRoot\.env")) { Copy-Item "$PSScriptRoot\.env.example" "$PSScriptRoot\.env"; Write-Host "Created relay\.env - open it and paste your DEVICE_API_TOKEN, then run this again."; exit }
schtasks /Create /F /SC ONLOGON /TN "NookRelay" /TR "`"$Node`" `"$PSScriptRoot\server.mjs`"" | Out-Null
schtasks /Run /TN "NookRelay" | Out-Null
Write-Host "Relay installed and started. Allow inbound TCP 2300 on Private networks in Windows Firewall if the Nook cannot reach it."
