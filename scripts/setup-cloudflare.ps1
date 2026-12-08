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
1. Cloudflare Dashboard → R2 → Manage R2 API Tokens → Create API token (Object Read & Write on trmnl-nook)
2. Note Account ID (Dashboard right sidebar)
3. npx wrangler secret put ADMIN_PIN
4. npx wrangler secret put DEVICE_API_TOKEN   # long random string
5. npx wrangler deploy
6. Put the same Account ID + R2 keys + ICS_URLS_JSON into GitHub Actions secrets on this repo
7. npm run render   (or Actions workflow_dispatch)
8. Point Nook api_base_url to https://trmnl-nook.<you>.workers.dev/api

'@
