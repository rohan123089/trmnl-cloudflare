# Nook Boards (TRMNL on Cloudflare)

A free, self-hosted TRMNL server for a Nook Simple Touch, with a phone app to control it.
No TRMNL cloud account or fee. Runs on Cloudflare's free plan, with GitHub Actions for the overnight redraws.

## What you get

- **Phone app** at `/app` (add it to your home screen). Four tabs:
  - **Now**: live picture of what's on the Nook, "show this now" for any board, pin or unpin.
  - **Boards**: make boards from templates (Today, Month, Countdown, Checklist, Note, Photos) with a live preview.
  - **Plan**: weekly schedule with time blocks per day, plus saved schedules you can load in one tap ("Normal", "Exam week").
  - **Photos**: albums for Photo boards (resized and dithered for e-ink).
- **Settings**: how often the Nook checks in (5 min to 4 h).

## How it works

```
phone  --Save-->  draws the board (SVG -> 16-gray PNG)  -->  Worker (R2 + KV)  <--polls--  Nook
GitHub Actions (hourly): fetch calendar + weather, redraw time-based boards  -->  Worker
```

- The **Worker** (`worker/`) serves the Nook API, the phone app, and stores config (KV) and pictures (R2).
  It never draws anything: Cloudflare's free plan only allows ~10 ms of CPU per request.
- The **phone** draws a board the moment you save it (`client/raster.js`).
- **GitHub Actions** (`render/ci-render.js`) runs hourly. It stores today's calendar and weather on the Worker and
  redraws boards whose content depends on the time (Today, Month, Countdown, Photos rotation).
  Notes and checklists only change when you edit them, so the phone draws those.
- `shared/` holds the board layouts, used by both the phone and the hourly job, so they look the same.

## Deploy

```powershell
npm install
npx wrangler secret put ADMIN_PIN          # choose a PIN, 6+ characters recommended
npx wrangler secret put DEVICE_API_TOKEN   # keep your existing value if the Nook is already set up
npm run deploy                             # builds the phone app, then deploys the Worker
```

GitHub → this repo → Settings → Secrets and variables → Actions:

| Secret | Value |
|---|---|
| `ADMIN_PIN` | the same PIN as above |
| `ICS_URLS_JSON` | `[{"name":"School","url":"<secret iCal address>"}]` (Google Calendar → Settings → Integrate calendar) |

Optional variable `WORKER_URL` if your Worker address is not `https://trmnl-nook.rohan-kula.workers.dev`.

Then open `/app`, sign in, and the first load draws every board. To redraw by hand: Actions → "Redraw Nook boards" → Run workflow.

Your existing config is upgraded automatically the first time the new Worker loads it.

## Point the Nook at it

`scripts/nook-cutover.ps1` (ADB connected, USB storage off) writes `api_base_url`, `api_token` and `allow_http=false` into the Nook's TRMNL app.
Screensaver must be set to TRMNL. Keep USB storage off, or the stock screensaver comes back.

### If the Nook cannot connect

The Nook's Android 2.1 may only speak old TLS versions that Cloudflare's `workers.dev` no longer accepts.
Test: open the `/app` address in the Nook's browser. If the TRMNL app shows only the stock screensaver after a refresh
and the "Nook checked in" line in the phone app never updates, the connection is the problem.
Options: a plain-HTTP relay on your LAN (the old Inker box can do that), or a custom domain with a lower minimum TLS version.

## Security notes

- Sign-in is a signed 30-day cookie (the PIN is never stored in the browser). Six wrong PINs lock the address out for 15 minutes.
- Pictures are served to the Nook through a signed link; photos and the calendar data need your sign-in.
- `/api/setup` is switched off. Set `ALLOW_SETUP=1` only if you need to register a new device.

## Local development

```powershell
copy .env.example .dev.vars   # then keep only ADMIN_PIN and DEVICE_API_TOKEN in it
npm run dev                   # http://localhost:8787/app
```

## Layout

- `worker/`: Nook API, phone app host, admin API
- `client/`: the phone app (bundled into `dist/` by `npm run build`)
- `shared/`: config model, schedule logic, board layouts, PNG encoder
- `render/`: hourly redraw job (calendar, weather, photos)
- `scripts/`: Cloudflare setup, Nook cutover, client build


## Nook connection: the phone relay (recommended)

The Nook (Android 2.1) cannot negotiate modern HTTPS, so it can't reach `workers.dev` directly.
`relay/server.mjs` is a zero-dependency Node server. Old devices talk plain HTTP to it on your
home Wi-Fi; it talks HTTPS upstream. It runs well on an Android phone via Termux.

1. Phone: install Termux and Termux:Boot from F-Droid, then `bash relay/termux-setup.sh`.
2. Edit `relay/config.json` (copy of `config.example.json`): paste the Worker's `DEVICE_API_TOKEN`.
3. Phone Settings > Apps > Termux > Battery > Unrestricted. Reserve the phone's IP in your router.
4. Nook: `api_base_url=http://<phone-ip>:2300/api`, `allow_http=true`.
5. Check `http://<phone-ip>:2300/` for status.

**Multiple devices:** add more entries to `devices` (each with its own `accessToken` the display sends,
and its own `upstream`). **Other services:** add `routes` (`{"path":"/svc/foo","target":"https://..."}`)
and anything on the phone's address becomes a plain-HTTP front for that HTTPS service.
The relay keeps each device's last picture, so short outages are invisible.

## Nook Hub Android app (one install for relay + devices + boards)

`android/` is a native app: a built-in relay service (replaces Termux), a Devices tab to add displays,
and a Boards tab that opens your Worker's phone UI. GitHub Actions builds the APK
(`.github/workflows/android.yml`, artifact `NookHub-debug-apk`). Untested on a phone until you install it.
