/**
 * Hourly job (GitHub Actions or `npm run render`).
 *  1. pulls the board config from your Worker (admin PIN header)
 *  2. fetches today's calendar events + weather and stores them on the Worker
 *  3. redraws the boards whose content changes with time and uploads the PNGs
 * Boards that only change when you edit them (note, checklist) are drawn by the phone.
 * Set FORCE_ALL=1 to redraw every board.
 */
import { faceKey } from '../shared/config.js';
import { getTemplate } from '../shared/templates.js';
import { pickPhotoIndex } from '../shared/config.js';
import { boardSvg } from '../shared/faces/index.js';
import { fetchTodayEvents } from './ics.js';
import { fetchWeather } from './weather.js';
import { svgToPng, photoToPng } from './raster.js';

const WORKER_URL = (process.env.WORKER_URL || '').replace(/\/$/, '');
const PIN = process.env.ADMIN_PIN || '';
if (!WORKER_URL || !PIN) {
  console.error('Set WORKER_URL and ADMIN_PIN');
  process.exit(1);
}
const auth = { 'X-Admin-Pin': PIN };

async function api(path, init = {}) {
  const res = await fetch(`${WORKER_URL}/admin/api${path}`, {
    ...init,
    headers: { ...auth, ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`${init.method || 'GET'} ${path} -> HTTP ${res.status}`);
  return res;
}

function icsList() {
  const parsed = JSON.parse(process.env.ICS_URLS_JSON || '[]');
  if (!Array.isArray(parsed)) throw new Error('ICS_URLS_JSON must be a JSON array');
  return parsed.map((x) =>
    typeof x === 'string' ? { name: '', url: x } : { name: x.name || '', url: x.icsUrl || x.url }
  );
}

async function main() {
  const { config } = await (await api('/config')).json();

  const [events, weather] = await Promise.all([
    fetchTodayEvents(icsList(), { maxEvents: 12 }).catch((e) => {
      console.warn('calendar failed:', e.message);
      return [];
    }),
    fetchWeather().catch((e) => {
      console.warn('weather failed:', e.message);
      return null;
    }),
  ]);
  // keep the last good weather if the lookup failed this time
  let lastWeather = null;
  if (!weather) lastWeather = (await (await api('/data')).json()).weather || null;
  const data = { updated: new Date().toISOString(), events, weather: weather || lastWeather };
  console.log(`events=${events.length} weather=${data.weather ? data.weather.temp + 'F' : 'n/a'}`);
  await api('/data', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  const force = process.env.FORCE_ALL === '1';
  let failed = 0;
  for (const board of config.boards) {
    const tpl = getTemplate(board.template);
    if (!tpl || (!tpl.dynamic && !force)) continue;
    try {
      let png;
      if (board.template === 'photos') {
        const album = config.albums.find((a) => a.id === board.fields?.albumId);
        const i = pickPhotoIndex(album?.images?.length || 0);
        if (i < 0) {
          console.log('skip photos board with no pictures:', board.id);
          continue;
        }
        const file = album.images[i];
        const img = await api(`/album-image/${encodeURIComponent(album.id)}/${encodeURIComponent(file)}`);
        png = await photoToPng(Buffer.from(await img.arrayBuffer()), board.fields?.caption || '');
      } else {
        png = await svgToPng(boardSvg(board, data));
      }
      await api(`/faces/${encodeURIComponent(board.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'image/png' },
        body: png,
      });
      console.log('uploaded', faceKey(board.id), png.length);
    } catch (e) {
      failed++;
      console.error('failed', board.id, e.message);
    }
  }
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
