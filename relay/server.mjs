/**
 * Phone relay: plain HTTP for old devices (Nook, Android 2.1), HTTPS upstream.
 * Runs on Node (Termux on Android, Pi, Windows). No dependencies.
 *
 *   node relay/server.mjs            (reads relay/config.json)
 *
 * Multiple devices: each entry in config.devices is one display. The Nook's
 * Access-Token picks which one it gets. Extra "routes" pass any other HTTPS
 * service through as plain HTTP, so the phone can serve more than one thing.
 */
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfgPath = process.env.RELAY_CONFIG || path.join(here, 'config.json');
let cfg;
try {
  cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
} catch (e) {
  console.error(`Cannot read ${cfgPath}: ${e.message}\nCopy relay/config.example.json to relay/config.json and edit it.`);
  process.exit(1);
}
const PORT = Number(process.env.PORT || cfg.port || 2300);
const devices = (cfg.devices || []).map((d, i) => ({
  name: d.name || `device${i + 1}`,
  upstream: String(d.upstream || '').replace(/\/$/, ''),
  upstreamToken: d.upstreamToken || '',
  accessToken: d.accessToken || '',
  filename: '', image: null, refresh: 3600, lastOk: 0, lastError: '',
}));
const routes = (cfg.routes || []).map((r) => ({ path: r.path.replace(/\/$/, ''), target: r.target.replace(/\/$/, ''), headers: r.headers || {} }));
if (!devices.length && !routes.length) { console.error('Config has no devices or routes'); process.exit(1); }

const WHITE_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2fQAAAAASUVORK5CYII=', 'base64');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const lanIps = () => Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);

function pickDevice(req, url) {
  const tok = req.headers['access-token'] || url.searchParams.get('token') || '';
  if (tok) {
    const hit = devices.find((d) => d.accessToken && d.accessToken === tok);
    if (hit) return hit;
  }
  const open = devices.filter((d) => !d.accessToken);
  if (open.length === 1 && !tok) return open[0];
  if (open.length === 1 && devices.length === 1) return open[0]; // single device: accept whatever token the Nook has
  return null;
}

async function sync(d) {
  const res = await fetch(`${d.upstream}/api/display`, { headers: { 'Access-Token': d.upstreamToken }, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`display HTTP ${res.status}`);
  const j = await res.json();
  if (j.refresh_rate) d.refresh = Number(j.refresh_rate) || d.refresh;
  if (j.filename !== d.filename || !d.image) {
    const img = await fetch(j.image_url, { signal: AbortSignal.timeout(20000) });
    if (!img.ok) throw new Error(`image HTTP ${img.status}`);
    d.image = Buffer.from(await img.arrayBuffer());
    d.filename = j.filename;
    log(d.name, 'new picture', d.filename, d.image.length, 'bytes');
  }
  d.lastOk = Date.now(); d.lastError = '';
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

async function passthrough(req, res, r, rest, url) {
  const target = `${r.target}${rest}${url.search}`;
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const headers = { ...r.headers };
  for (const h of ['content-type', 'accept', 'authorization']) if (req.headers[h] && !headers[h]) headers[h] = req.headers[h];
  const up = await fetch(target, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body, signal: AbortSignal.timeout(20000), redirect: 'follow' });
  const buf = Buffer.from(await up.arrayBuffer());
  res.writeHead(up.status, { 'Content-Type': up.headers.get('content-type') || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(buf);
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // generic pass-through routes
    for (const r of routes) {
      if (p === r.path || p.startsWith(r.path + '/')) return await passthrough(req, res, r, p.slice(r.path.length), url);
    }
    if (p === '/api/display') {
      const d = pickDevice(req, url);
      if (!d) return send(res, 401, JSON.stringify({ status: 401, error: 'unknown access token' }));
      try { await sync(d); } catch (e) { d.lastError = e.message; log(d.name, 'upstream unavailable, using last picture:', e.message); }
      return send(res, 200, JSON.stringify({
        status: 0, image_url: `http://${req.headers.host}/image/${encodeURIComponent(d.name)}.png`,
        filename: d.filename || 'none', refresh_rate: d.refresh, reset_firmware: false, update_firmware: false,
        firmware_url: null, special_function: 'none', maximum_compatibility: false, temperature_profile: 'default',
      }));
    }
    const m = p.match(/^\/image\/(.+)\.png$/);
    if (m) {
      const name = decodeURIComponent(m[1]);
      const d = devices.find((x) => x.name === name) || (name === 'current' && devices.length === 1 ? devices[0] : null);
      return send(res, d ? 200 : 404, d ? d.image || WHITE_PNG : '{"error":"no such device"}', d ? 'image/png' : 'application/json');
    }
    if (p === '/api/setup') {
      const d = pickDevice(req, url) || devices[0];
      return send(res, 200, JSON.stringify({ status: 200, api_key: d?.accessToken || 'relay', friendly_id: (d?.name || 'NOOK').toUpperCase(), image_url: `http://${req.headers.host}/image/${d?.name}.png`, message: 'ok' }));
    }
    if (p === '/api/log' || p === '/api/logs') return send(res, 200, '{"status":200}');
    if (p === '/health' || p === '/') {
      const info = {
        ok: true, addresses: lanIps().map((ip) => `http://${ip}:${PORT}`),
        devices: devices.map((d) => ({ name: d.name, picture: d.filename || null, lastOkAgoSec: d.lastOk ? Math.round((Date.now() - d.lastOk) / 1000) : null, lastError: d.lastError || null })),
        routes: routes.map((r) => r.path),
      };
      return send(res, 200, JSON.stringify(info, null, 2));
    }
    send(res, 404, '{"error":"not found"}');
  } catch (e) {
    send(res, 500, JSON.stringify({ error: String(e.message || e) }));
  }
}).listen(PORT, '0.0.0.0', () => {
  log(`relay listening on port ${PORT}:`, lanIps().map((ip) => `http://${ip}:${PORT}`).join('  '));
  for (const d of devices) sync(d).catch((e) => { d.lastError = e.message; log(d.name, 'first sync failed:', e.message); });
});
