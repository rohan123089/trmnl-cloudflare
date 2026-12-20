import {
  migrateConfig,
  resolveBoardId,
  faceKey,
  minutesToNextChange,
  overrideLive,
} from '../shared/config.js';
import { TEMPLATES, getTemplate } from '../shared/templates.js';
import {
  isAdmin,
  makeSession,
  sessionCookie,
  clearCookie,
  safeEqual,
  signFace,
  loginAllowed,
  recordLoginFailure,
} from './auth.js';
import appHtml from '../dist/app.html';
import appJs from '../dist/app.client.js';

const REFRESH_CHOICES = [5, 15, 30, 60, 120, 240];
const PNG_1PX = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO5W2fQAAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch (err) {
      return json({ error: String(err?.message || err) }, 500);
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const p = url.pathname;

  // ---- Nook (device) ----
  if (p === '/api/display') return display(request, env);
  if (p === '/api/setup') return setup(request, env);
  if (p.startsWith('/image/')) return serveImage(request, env, url, p.slice(7));

  // ---- phone app shell ----
  if (p === '/' || p === '/app' || p === '/app/') {
    return new Response(appHtml, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
    });
  }
  if (p === '/app.js') {
    return new Response(appJs, {
      headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' },
    });
  }
  if (p === '/manifest.webmanifest') {
    return json(
      {
        name: 'Nook Boards',
        short_name: 'Nook',
        start_url: '/app',
        display: 'standalone',
        background_color: '#efe9db',
        theme_color: '#efe9db',
        icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
      },
      200,
      { 'Content-Type': 'application/manifest+json' }
    );
  }
  if (p === '/icon.svg') {
    return new Response(ICON, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' } });
  }

  if (p.startsWith('/admin/api/')) return admin(request, env, p.slice('/admin/api'.length));
  return json({ error: 'not found' }, 404);
}

const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#16140f"/><rect x="96" y="72" width="320" height="368" rx="22" fill="#efe9db"/><rect x="128" y="108" width="256" height="190" fill="#16140f"/><rect x="152" y="132" width="120" height="14" fill="#efe9db"/><rect x="152" y="160" width="190" height="10" fill="#efe9db"/><rect x="152" y="182" width="160" height="10" fill="#efe9db"/><circle cx="256" cy="366" r="26" fill="#c8402a"/></svg>`;

/* ---------------- storage helpers ---------------- */

async function loadConfig(env) {
  const raw = await env.CONFIG.get('config');
  let cfg;
  try {
    cfg = migrateConfig(raw ? JSON.parse(raw) : null);
  } catch {
    cfg = migrateConfig(null);
  }
  if (!raw) await saveConfig(env, cfg);
  return cfg;
}

function saveConfig(env, cfg) {
  return env.CONFIG.put('config', JSON.stringify(cfg));
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });
}

function header(request, name) {
  return request.headers.get(name) || '';
}

/* ---------------- Nook endpoints ---------------- */

async function display(request, env) {
  const token = header(request, 'Access-Token');
  if (!env.DEVICE_API_TOKEN || !safeEqual(token, env.DEVICE_API_TOKEN)) {
    return json({ status: 401, error: 'unauthorized' }, 401);
  }
  const cfg = await loadConfig(env);
  const boardId = resolveBoardId(cfg);
  const head = await env.BUCKET.head(faceKey(boardId));
  const version = head ? head.uploaded.getTime() : 0;
  const base = new URL(request.url).origin;
  const sig = await signFace(env, boardId);
  await env.CONFIG.put('lastSeen', JSON.stringify({ at: Date.now(), boardId, hasImage: Boolean(head) }));
  return json({
    status: 0,
    image_url: `${base}/image/${encodeURIComponent(boardId)}.png?t=${sig}`,
    filename: `${boardId}-${version}`,
    refresh_rate: (cfg.refreshMinutes || 60) * 60,
    reset_firmware: false,
    update_firmware: false,
    firmware_url: null,
    special_function: 'none',
    maximum_compatibility: false,
    temperature_profile: 'default',
  });
}

/** Registration is off unless ALLOW_SETUP=1, so the device token is never handed out. */
async function setup(request, env) {
  if (env.ALLOW_SETUP !== '1') return json({ error: 'not found' }, 404);
  if (!env.DEVICE_API_TOKEN) return json({ status: 500, message: 'DEVICE_API_TOKEN not set' }, 500);
  const base = new URL(request.url).origin;
  return json({
    status: 200,
    api_key: env.DEVICE_API_TOKEN,
    friendly_id: env.FRIENDLY_ID || 'NOOK1',
    image_url: `${base}/image/setup.png`,
    message: 'Registered',
  });
}

async function serveImage(request, env, url, rest) {
  const boardId = decodeURIComponent(rest).replace(/\.png$/i, '');
  const png = (body) =>
    new Response(body, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' } });
  if (boardId === 'setup') return png(PNG_1PX);
  const ok =
    safeEqual(url.searchParams.get('t') || '', await signFace(env, boardId)) ||
    (await isAdmin(request, env));
  if (!ok) return json({ error: 'forbidden' }, 403);
  const obj = await env.BUCKET.get(faceKey(boardId));
  return png(obj ? obj.body : PNG_1PX);
}

/* ---------------- admin API ---------------- */

async function admin(request, env, path) {
  const method = request.method.toUpperCase();

  if (path === '/login' && method === 'POST') {
    const rl = await loginAllowed(env, request);
    if (!rl.ok) return json({ error: 'Too many tries. Wait 15 minutes.' }, 429);
    const body = await request.json().catch(() => ({}));
    if (!env.ADMIN_PIN || !safeEqual(body.pin, env.ADMIN_PIN)) {
      await recordLoginFailure(env, rl);
      return json({ error: 'Wrong PIN' }, 401);
    }
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(await makeSession(env)) });
  }
  if (path === '/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearCookie() });
  }
  if (path === '/session') return json({ ok: await isAdmin(request, env) });

  if (!(await isAdmin(request, env))) return json({ error: 'unauthorized' }, 401);

  const body = ['POST', 'PUT'].includes(method) && /json/.test(header(request, 'Content-Type'))
    ? await request.json().catch(() => ({}))
    : {};

  if (path === '/config' && method === 'GET') return configResponse(env);

  /* ----- what the Nook shows ----- */
  if (path === '/override' && method === 'POST') {
    const cfg = await loadConfig(env);
    if (!cfg.boards.some((b) => b.id === body.boardId)) return json({ error: 'unknown board' }, 400);
    const mins = { '1h': 60, '4h': 240 }[body.until];
    let until = null;
    if (mins) until = new Date(Date.now() + mins * 60e3).toISOString();
    else if (body.until === 'change') {
      const next = minutesToNextChange(cfg);
      until = new Date(Date.now() + (next ? next.minutes : 60) * 60e3).toISOString();
    }
    cfg.override = { boardId: body.boardId, until };
    await saveConfig(env, cfg);
    return configResponse(env);
  }
  if (path === '/override' && method === 'DELETE') {
    const cfg = await loadConfig(env);
    cfg.override = null;
    await saveConfig(env, cfg);
    return configResponse(env);
  }

  if (path === '/settings' && method === 'POST') {
    const cfg = await loadConfig(env);
    if (REFRESH_CHOICES.includes(Number(body.refreshMinutes))) cfg.refreshMinutes = Number(body.refreshMinutes);
    await saveConfig(env, cfg);
    return configResponse(env);
  }

  /* ----- boards ----- */
  if (path === '/boards' && method === 'POST') {
    const cfg = await loadConfig(env);
    const tpl = getTemplate(body.template);
    if (!tpl) return json({ error: 'unknown template' }, 400);
    const id = /^[\w-]{3,40}$/.test(body.id || '') ? body.id : `board-${crypto.randomUUID().slice(0, 8)}`;
    const fields = {};
    for (const f of tpl.fields) fields[f.key] = String(body.fields?.[f.key] ?? '').slice(0, 2000);
    const board = { id, name: String(body.name || tpl.label).slice(0, 60), template: tpl.id, fields };
    const i = cfg.boards.findIndex((b) => b.id === id);
    if (i >= 0) cfg.boards[i] = board;
    else cfg.boards.push(board);
    await saveConfig(env, cfg);
    return json({ ...(await configPayload(env, cfg)), board });
  }
  if (path === '/boards/reorder' && method === 'POST') {
    const cfg = await loadConfig(env);
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const byId = new Map(cfg.boards.map((b) => [b.id, b]));
    const ordered = ids.map((id) => byId.get(id)).filter(Boolean);
    for (const b of cfg.boards) if (!ordered.includes(b)) ordered.push(b);
    cfg.boards = ordered;
    await saveConfig(env, cfg);
    return configResponse(env);
  }
  let m = path.match(/^\/boards\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const cfg = await loadConfig(env);
    if (cfg.boards.length <= 1) return json({ error: 'Keep at least one board' }, 400);
    cfg.boards = cfg.boards.filter((b) => b.id !== id);
    for (const s of cfg.schedules) {
      s.rows = s.rows.filter((r) => r.boardId !== id);
      if (s.defaultBoardId === id) s.defaultBoardId = cfg.boards[0].id;
    }
    if (cfg.override?.boardId === id) cfg.override = null;
    await saveConfig(env, cfg);
    await env.BUCKET.delete(faceKey(id)).catch(() => {});
    return configResponse(env);
  }

  /* ----- schedules ----- */
  if (path === '/schedules' && method === 'POST') {
    const cfg = await loadConfig(env);
    const ids = new Set(cfg.boards.map((b) => b.id));
    const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 40).map((r, i) => ({
      id: String(r.id || `row-${crypto.randomUUID().slice(0, 6)}`),
      boardId: String(r.boardId),
      start: /^\d{1,2}:\d{2}$/.test(r.start) ? r.start : '00:00',
      end: /^\d{1,2}:\d{2}$/.test(r.end) ? r.end : '23:59',
      days: (Array.isArray(r.days) ? r.days : [0, 1, 2, 3, 4, 5, 6]).filter((d) => d >= 0 && d <= 6),
    })).filter((r) => ids.has(r.boardId) && r.days.length);
    const id = body.id && cfg.schedules.some((s) => s.id === body.id) ? body.id : `sched-${crypto.randomUUID().slice(0, 8)}`;
    const sched = {
      id,
      name: String(body.name || 'Schedule').slice(0, 40),
      defaultBoardId: ids.has(body.defaultBoardId) ? body.defaultBoardId : cfg.boards[0].id,
      rows,
    };
    const i = cfg.schedules.findIndex((s) => s.id === id);
    if (i >= 0) cfg.schedules[i] = sched;
    else cfg.schedules.push(sched);
    await saveConfig(env, cfg);
    return json({ ...(await configPayload(env, cfg)), schedule: sched });
  }
  m = path.match(/^\/schedules\/([^/]+)\/activate$/);
  if (m && method === 'POST') {
    const cfg = await loadConfig(env);
    const id = decodeURIComponent(m[1]);
    if (!cfg.schedules.some((s) => s.id === id)) return json({ error: 'unknown schedule' }, 400);
    cfg.activeScheduleId = id;
    cfg.override = null;
    await saveConfig(env, cfg);
    return configResponse(env);
  }
  m = path.match(/^\/schedules\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const cfg = await loadConfig(env);
    const id = decodeURIComponent(m[1]);
    if (cfg.schedules.length <= 1) return json({ error: 'Keep at least one schedule' }, 400);
    cfg.schedules = cfg.schedules.filter((s) => s.id !== id);
    if (cfg.activeScheduleId === id) cfg.activeScheduleId = cfg.schedules[0].id;
    await saveConfig(env, cfg);
    return configResponse(env);
  }

  /* ----- albums & photos ----- */
  if (path === '/albums' && method === 'POST') {
    const cfg = await loadConfig(env);
    cfg.albums.push({
      id: `album-${crypto.randomUUID().slice(0, 8)}`,
      name: String(body.name || 'Album').slice(0, 60),
      images: [],
    });
    await saveConfig(env, cfg);
    return configResponse(env);
  }
  m = path.match(/^\/albums\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const id = decodeURIComponent(m[1]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === id);
    cfg.albums = cfg.albums.filter((a) => a.id !== id);
    for (const b of cfg.boards) if (b.template === 'photos' && b.fields?.albumId === id) b.fields.albumId = '';
    await saveConfig(env, cfg);
    for (const img of album?.images || []) await env.BUCKET.delete(`albums/${id}/${img}`).catch(() => {});
    return configResponse(env);
  }
  m = path.match(/^\/albums\/([^/]+)\/upload$/);
  if (m && method === 'POST') {
    const id = decodeURIComponent(m[1]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === id);
    if (!album) return json({ error: 'album not found' }, 404);
    const form = await request.formData();
    for (const file of form.getAll('files')) {
      if (!file || typeof file === 'string' || file.size > 8e6) continue;
      const name = `${Date.now()}-${crypto.randomUUID().slice(0, 4)}.jpg`;
      await env.BUCKET.put(`albums/${id}/${name}`, file.stream(), {
        httpMetadata: { contentType: file.type || 'image/jpeg' },
      });
      album.images.push(name);
    }
    await saveConfig(env, cfg);
    return configResponse(env);
  }
  m = path.match(/^\/albums\/([^/]+)\/images\/([^/]+)$/);
  if (m && method === 'DELETE') {
    const albumId = decodeURIComponent(m[1]);
    const img = decodeURIComponent(m[2]);
    const cfg = await loadConfig(env);
    const album = cfg.albums.find((a) => a.id === albumId);
    if (!album) return json({ error: 'album not found' }, 404);
    album.images = album.images.filter((x) => x !== img);
    await saveConfig(env, cfg);
    await env.BUCKET.delete(`albums/${albumId}/${img}`).catch(() => {});
    return configResponse(env);
  }
  m = path.match(/^\/album-image\/([^/]+)\/([^/]+)$/);
  if (m && method === 'GET') {
    const obj = await env.BUCKET.get(`albums/${decodeURIComponent(m[1])}/${decodeURIComponent(m[2])}`);
    if (!obj) return json({ error: 'not found' }, 404);
    return new Response(obj.body, {
      headers: {
        'Content-Type': obj.httpMetadata?.contentType || 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  }

  /* ----- drawn faces and the calendar/weather data they use ----- */
  m = path.match(/^\/faces\/([^/]+)$/);
  if (m && method === 'PUT') {
    const id = decodeURIComponent(m[1]).replace(/\.png$/i, '');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.byteLength < 60 || bytes.byteLength > 2e6) return json({ error: 'bad image' }, 400);
    await env.BUCKET.put(faceKey(id), bytes, { httpMetadata: { contentType: 'image/png' } });
    return json({ ok: true, bytes: bytes.byteLength });
  }
  if (m && method === 'GET') {
    const id = decodeURIComponent(m[1]).replace(/\.png$/i, '');
    const obj = await env.BUCKET.get(faceKey(id));
    if (!obj) return json({ error: 'not drawn yet' }, 404);
    return new Response(obj.body, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
    });
  }
  if (path === '/data' && method === 'PUT') {
    await env.BUCKET.put('data.json', JSON.stringify(body), { httpMetadata: { contentType: 'application/json' } });
    return json({ ok: true });
  }
  if (path === '/data' && method === 'GET') {
    const obj = await env.BUCKET.get('data.json');
    return json(obj ? JSON.parse(await obj.text()) : { events: [], weather: null, updated: null });
  }

  return json({ error: 'not found' }, 404);
}

async function configPayload(env, cfg) {
  const now = new Date();
  const activeBoardId = resolveBoardId(cfg, now);
  const live = overrideLive(cfg, now);
  const seen = await env.CONFIG.get('lastSeen');
  const faces = {};
  for (const b of cfg.boards) {
    const h = await env.BUCKET.head(faceKey(b.id));
    faces[b.id] = h ? h.uploaded.getTime() : 0;
  }
  return {
    config: cfg,
    templates: TEMPLATES,
    faces,
    status: {
      now: now.getTime(),
      activeBoardId,
      source: live ? 'pinned' : 'schedule',
      next: minutesToNextChange(cfg, now),
      lastSeen: seen ? JSON.parse(seen) : null,
    },
  };
}

async function configResponse(env) {
  return json(await configPayload(env, await loadConfig(env)));
}
