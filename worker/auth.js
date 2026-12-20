/** Signed session cookies + signed image links. Secrets never leave the Worker. */
const enc = new TextEncoder();
export const SESSION_COOKIE = 'nook_session';
const SESSION_DAYS = 30;

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return b64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message))));
}

export function safeEqual(a, b) {
  a = String(a ?? '');
  b = String(b ?? '');
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export async function makeSession(env) {
  const exp = Date.now() + SESSION_DAYS * 86400e3;
  return `${exp}.${await hmac(env.ADMIN_PIN, `session:${exp}`)}`;
}

export function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}`;
}

export function clearCookie() {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function cookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}

/** Cookie (phone) or X-Admin-Pin header (the hourly job). */
export async function isAdmin(request, env) {
  if (!env.ADMIN_PIN) return false;
  const pin = request.headers.get('X-Admin-Pin');
  if (pin && safeEqual(pin, env.ADMIN_PIN)) return true;
  const token = cookie(request, SESSION_COOKIE);
  const dot = token.indexOf('.');
  if (dot < 1) return false;
  const exp = Number(token.slice(0, dot));
  if (!exp || exp < Date.now()) return false;
  return safeEqual(token.slice(dot + 1), await hmac(env.ADMIN_PIN, `session:${exp}`));
}

/** Short signature the Nook carries in its image URL (it cannot send cookies). */
export function signFace(env, boardId) {
  return hmac(env.DEVICE_API_TOKEN || '', `img:${boardId}`).then((s) => s.slice(0, 22));
}

/** 6 wrong PINs per 15 minutes per address. */
export async function loginAllowed(env, request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = `rl:${ip}`;
  const n = Number((await env.CONFIG.get(key)) || 0);
  return { ok: n < 6, key, n };
}

export async function recordLoginFailure(env, rl) {
  await env.CONFIG.put(rl.key, String(rl.n + 1), { expirationTtl: 900 });
}
