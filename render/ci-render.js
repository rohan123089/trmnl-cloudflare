/**
 * CI render: no R2 credentials required.
 * Reads board config from the live Worker public endpoint (fallback: defaultConfig),
 * writes PNGs under out/faces/ for the workflow to publish on the `generated` branch.
 */
import fs from 'node:fs';
import path from 'node:path';
import { defaultConfig, faceKey } from '../shared/config.js';
import { fetchTodayEvents } from './ics.js';
import { fetchWeather } from './weather.js';
import { RENDERERS } from './templates/index.js';
import { chicagoYMD } from './ics.js';

function parseIcsConfig() {
  const raw = process.env.ICS_URLS_JSON || '[]';
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error('ICS_URLS_JSON must be a JSON array');
  return parsed.map((x) =>
    typeof x === 'string' ? { name: '', url: x } : { name: x.name || '', url: x.icsUrl || x.url }
  );
}

function pickAlbumImage(album, now = new Date()) {
  const images = album?.images || [];
  if (!images.length) return null;
  const { y, mo, d } = chicagoYMD(now);
  const hour = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      hour12: false,
    }).format(now)
  );
  return images[(y * 400 + mo * 32 + d * 24 + hour) % images.length];
}

async function loadConfig() {
  const url = process.env.PUBLIC_CONFIG_URL;
  if (url) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
      console.warn('public config HTTP', res.status);
    } catch (e) {
      console.warn('public config failed', e.message);
    }
  }
  return defaultConfig();
}

async function main() {
  const outRoot = path.resolve('out');
  fs.mkdirSync(path.join(outRoot, 'faces'), { recursive: true });

  const config = await loadConfig();
  fs.writeFileSync(path.join(outRoot, 'config.json'), JSON.stringify(config, null, 2));

  const ics = parseIcsConfig();
  const [events, weather] = await Promise.all([
    fetchTodayEvents(ics, { maxEvents: 12 }),
    fetchWeather().catch((e) => {
      console.warn('weather failed', e.message);
      return null;
    }),
  ]);
  console.log(`events=${events.length} weather=${weather ? weather.temp + 'F' : 'n/a'} boards=${config.boards.length}`);

  for (const board of config.boards || []) {
    const renderer = RENDERERS[board.template];
    if (!renderer) {
      console.warn('skip', board.template, board.id);
      continue;
    }

    let png;
    if (board.template === 'agenda') png = await renderer({ events, weather });
    else if (board.template === 'month') png = await renderer({ weather });
    else if (board.template === 'text') {
      png = await renderer({
        title: board.fields?.title || board.name,
        body: board.fields?.body || '',
      });
    } else if (board.template === 'photos') {
      // Album binaries live in R2; CI can't read them without keys — emit placeholder.
      png = await renderer({ imageBuffer: null, albumName: board.fields?.albumId || 'album' });
    }

    const key = faceKey(board.id); // faces/<id>.png
    const dest = path.join(outRoot, key);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, png);
    console.log('wrote', dest, png.length);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
