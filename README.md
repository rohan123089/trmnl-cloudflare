# TRMNL Nook (Cloudflare) — separate from Kula

Self-hosted **TRMNL BYOS** for the Nook sleep face, plus a small phone web app to manage boards, albums, and schedule.

- **Not part of Kula.** Different project, different Worker, different R2 bucket. Kula stays the PDF/vault app.
- **Same Cloudflare account** is fine (and intended): one login, separate `trmnl-nook` Worker + `trmnl-nook` R2 bucket + its own KV.

Overnight updates work with the laptop off: GitHub Actions renders faces hourly → R2; the Nook polls the Worker.

## URLs (after deploy)

| What | Where |
|------|--------|
| Phone admin | `https://trmnl-nook.<subdomain>.workers.dev/app` |
| Device API | `https://trmnl-nook.<subdomain>.workers.dev/api` |

PIN gate on `/app` (`ADMIN_PIN` secret).

## Boards (templates)

- **Agenda** — today’s Google Calendar events + Chicago weather  
- **Month** — month grid + weather  
- **Photos** — image from an album you upload in `/app`  
- **Text** — title + body  

Schedule windows and **Show now** overrides are edited in `/app`. New templates later = add a renderer under `render/templates/` + registry entry.

## One-time setup

```powershell
cd $env:USERPROFILE\Organized\Projects\trmnl-cloudflare
npm install
.\scripts\setup-cloudflare.ps1
```

Then:

1. Cloudflare Dashboard → **R2** → API tokens → create **Object Read & Write** for bucket `trmnl-nook`. Copy Account ID, Access Key ID, Secret.
2. Secrets for the Worker:
   ```powershell
   npx wrangler secret put ADMIN_PIN
   npx wrangler secret put DEVICE_API_TOKEN   # long random string; Nook api_token
   ```
3. Deploy:
   ```powershell
   npx wrangler deploy
   ```
4. This repo is **https://github.com/rohan123089/trmnl-cloudflare** (private, not Kula). Actions secrets:
   - `ICS_URLS_JSON` — JSON array of `{ "name", "url" }` (from `trmnl-inker/calendar-config.json`; never commit)
   - `ADMIN_PIN` — same PIN as the Worker (uploads faces via `PUT /admin/api/faces/...`)
5. Hourly schedule: `.github/workflows/render.yml` (`cron: 5 * * * *`) + manual `gh workflow run "Render TRMNL faces"`.

Live Worker (same Cloudflare account as Kula, **different** Worker/bucket): `https://trmnl-nook.rohan-kula.workers.dev`

### Automatic from here?

Yes for **face content**: GitHub Actions re-renders today’s Agenda every hour and uploads to R2 — laptop can be off.

Nook must still be pointed at Cloudflare once (`scripts/nook-cutover.ps1` over ADB, USB storage off). Until then it keeps using local Inker.

## Nook prefs (ADB, USB storage off)

```
api_base_url = https://trmnl-nook.<subdomain>.workers.dev/api
api_token    = <DEVICE_API_TOKEN>
allow_http   = false
```

Screensaver → **TRMNL**. This does not change Kula on the Nook.

## Local Inker

`Projects/trmnl-inker` remains an optional LAN designer. After cutover it is **not** required for overnight refreshes.

## Layout

- `worker/` — BYOS API + `/app` admin UI  
- `render/` — Node face renderers (Actions / `npm run render`)  
- `shared/` — config + template registry  
