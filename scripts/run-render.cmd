@echo off
cd /d "%~dp0.."
set RENDER_UPLOAD=wrangler
set R2_BUCKET=trmnl-nook
REM ICS_URLS_JSON is read from calendar-config.json by run-render.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run-render.ps1"
