/**
 * Nook relay: speaks plain HTTP to the Nook (Android 2.1 cannot do modern HTTPS)
 * and talks HTTPS to your Cloudflare Worker on its behalf.
 *
 *   Nook --http--> this relay --https--> Worker
 *
 * No dependencies. Node 18+.   node relay/server.mjs
 * Settings come from environment variables or relay/.env:
 *   UPSTREAM          https://trmnl-nook.<you>.workers.dev
 *   DEVICE_API_TOKEN  same token the Worker has
 *   PORT              2300 (default)
 *   RELAY_TOKEN       optional: token the Nook sends (default: accept any, LAN only)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
try {
  for (const line of fs.readFileSync(path.join(here, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}

const UPSTREAM = (process.env.UPSTREAM || '').replace(/\/$/, '');
const TOKEN = process.env.DEVICE_API_TOKEN || '';
const PORT = Number(process.env.PORT || 2300);
const RELAY_TOKEN = process.env.RELAY_TOKEN || '';
if (!UPSTREAM || !TOKEN) {
  console.error('Set UPSTREAM and DEVICE_API_TOKEN (see relay/.env.example)');
  process.exit(1);
}

const WHITE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2fQAAAAASUVORK5CYII=',
  'base64'
);
const cache = { filename: '', image: null, refresh: 3600 };
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function sync() {
  const res = await fetch(`${UPSTREAM}/api/display`, {
    headers: { 'Access-Token': TOKEN },
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`display HTTP ${res.status}`);
  const d = await res.json();
  if (d.refresh_rate) cache.refresh = Number(d.refresh_rate) || cache.refresh;
  if (d.filename !== cache.filename || !cache.image) {
    const img = await fetch(d.image_url, { signal: AbortSignal.timeout(15000) });
    if (!img.ok) throw new Error(`image HTTP ${img.status}`);
    cache.image = Buffer.from(await img.arrayBuffer());
    cache.filename = d.filename;
    log('new picture', d.filename, cache.image.length, 'bytes');
  }
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    try {
      if (p === '/api/display') {
        if (RELAY_TOKEN && req.headers['access-token'] !== RELAY_TOKEN) {
          return send(res, 401, JSON.stringify({ status: 401, error: 'unauthorized' }));
        }
        try {
          await sync();
        } catch (e) {
          log('upstream unavailable, using last picture:', e.message);
        }
        const base = `http://${req.headers.host}`;
        return send(
          res,
          200,
          JSON.stringify({
            status: 0,
            image_url: `${base}/image/current.png`,
            filename: cache.filename || 'none',
            refresh_rate: cache.refresh,
            reset_firmware: false,
            update_firmware: false,
            firmware_url: null,
            special_function: 'none',
            maximum_compatibility: false,
            temperature_profile: 'default',
          })
        );
      }
      if (p === '/image/current.png') return send(res, 200, cache.image || WHITE_PNG, 'image/png');
      if (p === '/api/setup') {
        return send(res, 200, JSON.stringify({ status: 200, api_key: RELAY_TOKEN || TOKEN, friendly_id: 'NOOK1', image_url: `http://${req.headers.host}/image/current.png`, message: 'ok' }));
      }
      if (p === '/api/log' || p === '/api/logs') return send(res, 200, '{"status":200}');
      if (p === '/health') return send(res, 200, JSON.stringify({ ok: true, filename: cache.filename, hasImage: Boolean(cache.image) }));
      send(res, 404, '{"error":"not found"}');
    } catch (e) {
      send(res, 500, JSON.stringify({ error: String(e.message || e) }));
    }
  })
  .listen(PORT, '0.0.0.0', () => {
    log(`relay on http://0.0.0.0:${PORT}  ->  ${UPSTREAM}`);
    sync().catch((e) => log('first sync failed:', e.message));
  });
