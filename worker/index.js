import { defaultConfig, resolveBoardId, faceKey } from '../shared/config.js';
import { TEMPLATES } from '../shared/templates.js';
import appHtml from './app.html';
import appJs from './app.client.js';

const CONFIG_KEY = 'config';
const SESSION_COOKIE = 'trmnl_admin';
const SESSION_TTL_SEC = 60 * 60 * 24 * 30;

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, ctx);
    } catch (err) {
      return json({ error: String(err?.message || err) }, 500);
    }
  },
};

async function handle(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/setup') return setup(request, env);
  if (path === '/api/display') return display(request, env);
  if (path === '/public/config.json') {
    const cfg = await loadConfig(env);
    return json(cfg);
  }
  if (path.startsWith('/image/')) return serveFace(request, env, path.slice('/image/'.length));
  if (path.startsWith('/album-image/')) return serveAlbumImage(request, env, path.slice('/album-image/'.length));

  if (path === '/app' || path === '/app/') {
    return new Response(appHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
  if (path === '/app.js') {
    return new Response(appJs, { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } });
  }
  if (path === '/face' || path === '/face/') {
    return Response.redirect(new URL('/app', url).toString(), 302);
  }

  if (path.startsWith('/admin/api/')) {
    return adminApi(request, env, path.slice('/admin/api'.length));
  }

  if (path === '/' || path === '') {
    return Response.redirect(new URL('/app', url).toString(), 302);
  }

  return json({ error: 'not found' }, 404);
}

async function loadConfig(env) {
  const raw = await env.CONFIG.get(CONFIG_KEY);
  if (!raw) {
    const cfg = defaultConfig();
    await saveConfig(env, cfg);
    return cfg;
  }
  try {
    return JSON.parse(raw);
  } catch {
    return defaultConfig();
  }
}

async function saveConfig(env, cfg) {
  const body = JSON.stringify(cfg, null, 2);
  await env.CONFIG.put(CONFIG_KEY, body);
  await env.BUCKET.put('config.json', body, {
    httpMetadata: { contentType: 'application/json' },
  });
}

function headerCI(headers, name) {
  for (const [k, v] of headers.entries()) {
    if (k.toLowerCase() === name.toLowerCase()) return v;
  }
  return null;
}

async function setup(request, env) {
  const id = headerCI(request.headers, 'ID') || headerCI(request.headers, 'id');
  const token = env.DEVICE_API_TOKEN;
  if (!token) return json({ status: 500, message: 'DEVICE_API_TOKEN not set' }, 500);
  const base = new URL(request.url).origin;
  return json({
    status: 200,
    api_key: token,
    friendly_id: env.FRIENDLY_ID || 'NOOK1',
    image_url: `${base}/image/setup.png`,
    message: `Registered ${id || 'device'}`,
  });
}

async function display(request, env) {
  const token = headerCI(request.headers, 'Access-Token') || headerCI(request.headers, 'access-token');
  if (!env.DEVICE_API_TOKEN || token !== env.DEVICE_API_TOKEN) {
    return json({ status: 401, error: 'unauthorized' }, 401);
  }
  const cfg = await loadConfig(env);
  const boardId = resolveBoardId(cfg);
  const base = new URL(request.url).origin;
  const filename = `face-${boardId}-${Date.now()}`;
  return json({
    status: 0,
    image_url: `${base}/image/${encodeURIComponent(boardId)}.png`,
    filename,
    refresh_rate: 3600,
    reset_firmware: false,
    update_firmware: false,
    firmware_url: null,
    special_function: 'none',
    maximum_compatibility: false,
    temperature_profile: 'default',
  });
}

async function serveFace(request, env, rest) {
  let boardId = decodeURIComponent(rest || '').replace(/\.png$/i, '');
  if (!boardId || boardId === 'setup') {
    return placeholderPng(env, 'TRMNL');
  }
  const key = faceKey(boardId);
  let obj = await env.BUCKET.get(key);
  if (!obj) {
    const cfg = await loadConfig(env);
    obj = await env.BUCKET.get(faceKey(cfg.defaultBoardId));
  }
  if (obj) {
    return new Response(obj.body, {
      headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/png',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Overnight Actions publishes faces to the `generated` branch (no CF API token needed).
  const gh = `https://raw.githubusercontent.com/rohan123089/trmnl-cloudflare/generated/${key}`;
  const upstream = await fetch(gh, { cf: { cacheTtl: 60 } });
  if (upstream.ok) {
    return new Response(upstream.body, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
    });
  }
  return placeholderPng(env, 'No image yet');
}

async function serveAlbumImage(request, env, rest) {
  const parts = rest.split('/').map(decodeURIComponent);
  if (parts.length < 2) return json({ error: 'bad path' }, 400);
  const [albumId, file] = parts;
  const obj = await env.BUCKET.get(`albums/${albumId}/${file}`);
  if (!obj) return json({ error: 'not found' }, 404);
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}

async function placeholderPng(env, text) {
  // Minimal 1x1 PNG; Nook may show blank until first render — better than 404 flash loops
  const png = Uint8Array.from(
    atob(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2fQAAAAASUVORK5CYII='
    ),
    (c) => c.charCodeAt(0)
  );
  return new Response(png, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store', 'X-Placeholder': text },
  });
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const out = {};
  for (const part of raw.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (!k) continue;
    out[k] = decodeURIComponent(rest.join('=') || '');
  }
  return out;
}

function sessionOk(request, env) {
  const cookies = parseCookies(request);
  const expected = env.ADMIN_SESSION_SECRET || env.ADMIN_PIN;
  if (expected && cookies[SESSION_COOKIE] === expected) return true;
  // CI / scripts: X-Admin-Pin header
  const pin = request.headers.get('X-Admin-Pin');
  return Boolean(expected && pin && pin === env.ADMIN_PIN);
}

function setSessionHeaders(env) {
  const value = env.ADMIN_SESSION_SECRET || env.ADMIN_PIN;
  return {
    'Set-Cookie': `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`,
  };
}

async function adminApi(request, env, path) {
  const method = request.method.toUpperCase();

  if (path === '/login' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    if (!env.ADMIN_PIN || body.pin !== env.ADMIN_PIN) {
      return json({ error: 'bad pin' }, 401);
    }
    return json({ ok: true }, 200, setSessionHeaders(env));
  }

  if (path === '/session' && method === 'GET') {
    return json({ ok: sessionOk(request, env) });
  }

  if (!sessionOk(request, env)) return json({ error: 'unauthorized' }, 401);

  if (path === '/config' && method === 'GET') {
    const cfg = await loadConfig(env);
    const activeBoardId = resolveBoardId(cfg);
    let source = 'default';
    if (cfg.override?.boardId === activeBoardId) source = 'override';
    else if ((cfg.schedule || []).length) source = 'schedule';
    return json({
      config: cfg,
      templates: TEMPLATES,
      status: { activeBoardId, source },
    });
  }

  if (path === '/override' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cfg = await loadConfig(env);
    if (!cfg.boards.some((b) => b.id === body.boardId)) {
      return json({ error: 'unknown board' }, 400);
    }
    let until = null;
    if (body.untilMode === '1') until = new Date(Date.now() + 3600e3).toISOString();
    if (body.untilMode === '4') until = new Date(Date.now() + 4 * 3600e3).toISOString();
    if (body.untilMode === 'boundary') until = nextBoundaryIso(cfg);
    cfg.override = { boardId: body.boardId, until };
    await saveConfig(env, cfg);
    return json({ ok: true, config: cfg });
  }

  if (path === '/override' && method === 'DELETE') {
    const cfg = await loadConfig(env);
    cfg.override = null;
    await saveConfig(env, cfg);
    return json({ ok: true, config: cfg });
  }

  if (path === '/boards' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cfg = await loadConfig(env);
    if (!TEMPLATES.some((t) => t.id === body.template)) {
      return json({ error: 'unknown template' }, 400);
    }
    const id = body.id || `board-${crypto.randomUUID().slice(0, 8)}`;
    const existing = cfg.boards.findIndex((b) => b.id === id);
    const board = {
      id,
      name: String(body.name || 'Board').slice(0, 80),
      template: body.template,
      fields: body.fields || {},
    };
    if (existing >= 0) cfg.boards[existing] = board;
    else cfg.boards.push(board);
    await saveConfig(env, cfg);
    return json({ ok: true, board, config: cfg });
  }

  const boardDelete = path.match(/^\/boards\/([^/]+)$/);
  if (boardDelete && method === 'DELETE') {
    const id = decodeURIComponent(boardDelete[1]);
    const cfg = await loadConfig(env);
    if (cfg.boards.length <= 1) return json({ error: 'keep at least one board' }, 400);
    cfg.boards = cfg.boards.filter((b) => b.id !== id);
    cfg.schedule = (cfg.schedule || []).filter((s) => s.boardId !== id);
    if (cfg.defaultBoardId === id) cfg.defaultBoardId = cfg.boards[0].id;
    if (cfg.override?.boardId === id) cfg.override = null;
    await saveConfig(env, cfg);
    try {
      await env.BUCKET.delete(faceKey(id));
    } catch {}
    return json({ ok: true, config: cfg });
  }

  if (path === '/albums' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cfg = await loadConfig(env);
    const album = {
      id: `album-${crypto.randomUUID().slice(0, 8)}`,
      name: String(body.name || 'Album').slice(0, 80),
      images: [],
    };
    cfg.albums.push(album);
    await saveConfig(env, cfg);
    return json({ ok: true, album, config: cfg });
  }

  const albumDelete = path.match(/^\/albums\/([^/]+)$/);
  if (albumDelete && method === 'DELETE') {
    const id = decodeURIComponent(albumDelete[1]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === id);
    cfg.albums = cfg.albums.filter((a) => a.id !== id);
    for (const b of cfg.boards) {
      if (b.template === 'photos' && b.fields?.albumId === id) b.fields.albumId = '';
    }
    await saveConfig(env, cfg);
    if (album) {
      for (const img of album.images || []) {
        try {
          await env.BUCKET.delete(`albums/${id}/${img}`);
        } catch {}
      }
    }
    return json({ ok: true, config: cfg });
  }

  const albumUpload = path.match(/^\/albums\/([^/]+)\/upload$/);
  if (albumUpload && method === 'POST') {
    const id = decodeURIComponent(albumUpload[1]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === id);
    if (!album) return json({ error: 'album not found' }, 404);
    const form = await request.formData();
    const files = form.getAll('files');
    album.images = album.images || [];
    for (const file of files) {
      if (!file || typeof file === 'string') continue;
      const safe = `${Date.now()}-${(file.name || 'img').replace(/[^\w.-]+/g, '_').slice(0, 80)}`;
      await env.BUCKET.put(`albums/${id}/${safe}`, file.stream(), {
        httpMetadata: { contentType: file.type || 'image/jpeg' },
      });
      album.images.push(safe);
    }
    await saveConfig(env, cfg);
    return json({ ok: true, album, config: cfg });
  }

  const imageDelete = path.match(/^\/albums\/([^/]+)\/images\/([^/]+)$/);
  if (imageDelete && method === 'DELETE') {
    const albumId = decodeURIComponent(imageDelete[1]);
    const img = decodeURIComponent(imageDelete[2]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === albumId);
    if (!album) return json({ error: 'album not found' }, 404);
    album.images = (album.images || []).filter((x) => x !== img);
    await saveConfig(env, cfg);
    try {
      await env.BUCKET.delete(`albums/${albumId}/${img}`);
    } catch {}
    return json({ ok: true, config: cfg });
  }

  if (path === '/schedule' && method === 'POST') {
    const body = await request.json().catch(() => ({}));
    const cfg = await loadConfig(env);
    if (body.defaultBoardId && cfg.boards.some((b) => b.id === body.defaultBoardId)) {
      cfg.defaultBoardId = body.defaultBoardId;
    }
    cfg.schedule = Array.isArray(body.schedule) ? body.schedule : cfg.schedule;
    await saveConfig(env, cfg);
    return json({ ok: true, config: cfg });
  }

  const faceUpload = path.match(/^\/faces\/([^/]+)$/);
  if (faceUpload && method === 'PUT') {
    const boardId = decodeURIComponent(faceUpload[1]).replace(/\.png$/i, '');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength < 100) return json({ error: 'empty image' }, 400);
    await env.BUCKET.put(faceKey(boardId), bytes, {
      httpMetadata: { contentType: 'image/png' },
    });
    return json({ ok: true, key: faceKey(boardId), bytes: bytes.byteLength });
  }

  return json({ error: 'not found' }, 404);
}

function nextBoundaryIso(cfg) {
  // Approximate: +1 hour from now (schedule boundaries are local; good enough for override expiry)
  return new Date(Date.now() + 3600e3).toISOString();
}
