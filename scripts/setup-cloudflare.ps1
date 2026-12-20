# One-time Cloudflare setup: KV, R2, update wrangler.toml, print next steps.
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

Write-Host '== Cloudflare login (browser) =='
npx wrangler login

Write-Host '== Create KV namespace =='
$kvOut = npx wrangler kv namespace create CONFIG 2>&1 | Out-String
Write-Host $kvOut
$id = $null
if ($kvOut -match 'id\s*=\s*"([^"]+)"') { $id = $Matches[1] }
elseif ($kvOut -match '([a-f0-9]{32})') { $id = $Matches[1] }
if (-not $id) { throw 'Could not parse KV namespace id from wrangler output' }

Write-Host "KV id=$id"
$toml = Get-Content .\wrangler.toml -Raw
$toml = $toml -replace 'id = "REPLACE_AFTER_KV_CREATE"', "id = `"$id`""
$toml = $toml -replace 'preview_id = "REPLACE_AFTER_KV_CREATE"', "preview_id = `"$id`""
Set-Content -Path .\wrangler.toml -Value $toml -NoNewline

Write-Host '== Create R2 bucket trmnl-nook =='
npx wrangler r2 bucket create trmnl-nook 2>&1 | Write-Host

Write-Host @'

Next:
1. npx wrangler secret put ADMIN_PIN          # a PIN you choose (6+ characters recommended)
2. npx wrangler secret put DEVICE_API_TOKEN   # long random string, also used by the Nook
3. npm run deploy
4. GitHub repo -> Settings -> Secrets: ADMIN_PIN (same PIN) and ICS_URLS_JSON (calendar links)
5. Open https://trmnl-nook.<you>.workers.dev/app on your phone and add it to your home screen
6. Point the Nook at https://trmnl-nook.<you>.workers.dev/api (scripts/nook-cutover.ps1)

'@
