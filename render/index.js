import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { S3Client, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { defaultConfig, faceKey } from '../shared/config.js';
import { fetchTodayEvents, chicagoYMD } from './ics.js';
import { fetchWeather } from './weather.js';
import { RENDERERS } from './templates/index.js';

function required(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

function useWranglerUpload() {
  return process.env.RENDER_UPLOAD === 'wrangler' || !process.env.R2_ACCESS_KEY_ID;
}

function s3() {
  return new S3Client({
    region: 'auto',
    endpoint: `https://${required('CF_ACCOUNT_ID')}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: required('R2_ACCESS_KEY_ID'),
      secretAccessKey: required('R2_SECRET_ACCESS_KEY'),
    },
  });
}

function wranglerPut(bucket, key, filePath, contentType) {
  const args = ['wrangler', 'r2', 'object', 'put', `${bucket}/${key}`, '--file', filePath, '--remote'];
  if (contentType) args.push('--content-type', contentType);
  const r = spawnSync('npx', args, { stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error(`wrangler put failed for ${key}`);
}

function wranglerGet(bucket, key) {
  const tmp = path.join(os.tmpdir(), `trmnl-get-${Date.now()}-${path.basename(key)}`);
  const r = spawnSync(
    'npx',
    ['wrangler', 'r2', 'object', 'get', `${bucket}/${key}`, '--file', tmp, '--remote'],
    { stdio: 'pipe', shell: true, encoding: 'utf8' }
  );
  if (r.status !== 0 || !fs.existsSync(tmp)) return null;
  const buf = fs.readFileSync(tmp);
  try {
    fs.unlinkSync(tmp);
  } catch {}
  return buf;
}

async function streamToBuffer(body) {
  if (!body) return null;
  if (Buffer.isBuffer(body)) return body;
  if (typeof body.transformToByteArray === 'function') {
    return Buffer.from(await body.transformToByteArray());
  }
  const chunks = [];
  for await (const chunk of body) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function createStore(bucket) {
  if (useWranglerUpload()) {
    console.log('Using wrangler R2 upload (no R2 API keys)');
    return {
      async getJson(key) {
        const buf = wranglerGet(bucket, key);
        if (!buf) return null;
        return JSON.parse(buf.toString('utf8'));
      },
      async getBytes(key) {
        return wranglerGet(bucket, key);
      },
      async putBytes(key, body, contentType) {
        const tmp = path.join(os.tmpdir(), `trmnl-put-${Date.now()}-${path.basename(key)}`);
        fs.writeFileSync(tmp, body);
        try {
          wranglerPut(bucket, key, tmp, contentType);
        } finally {
          try {
            fs.unlinkSync(tmp);
          } catch {}
        }
      },
    };
  }

  const client = s3();
  return {
    async getJson(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        const buf = await streamToBuffer(out.Body);
        return JSON.parse(buf.toString('utf8'));
      } catch (err) {
        if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NoSuchKey') return null;
        throw err;
      }
    },
    async getBytes(key) {
      try {
        const out = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return streamToBuffer(out.Body);
      } catch (err) {
        if (err?.$metadata?.httpStatusCode === 404 || err?.name === 'NoSuchKey') return null;
        throw err;
      }
    },
    async putBytes(key, body, contentType) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
        })
      );
    },
  };
}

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
  const idx = (y * 400 + mo * 32 + d * 24 + hour) % images.length;
  return images[idx];
}

async function main() {
  const bucket = process.env.R2_BUCKET || 'trmnl-nook';
  const store = createStore(bucket);
  let config = await store.getJson('config.json');
  if (!config) {
    config = defaultConfig();
    await store.putBytes('config.json', Buffer.from(JSON.stringify(config, null, 2)), 'application/json');
    console.log('Wrote default config.json');
  }

  const ics = parseIcsConfig();
  const [events, weather] = await Promise.all([
    fetchTodayEvents(ics, { maxEvents: 12 }),
    fetchWeather().catch((e) => {
      console.warn('weather failed', e.message);
      return null;
    }),
  ]);
  console.log(`events=${events.length} weather=${weather ? weather.temp + 'F' : 'n/a'}`);

  for (const board of config.boards || []) {
    const renderer = RENDERERS[board.template];
    if (!renderer) {
      console.warn(`skip unknown template ${board.template} for ${board.id}`);
      continue;
    }

    let png;
    if (board.template === 'agenda') {
      png = await renderer({ events, weather });
    } else if (board.template === 'month') {
      png = await renderer({ weather });
    } else if (board.template === 'text') {
      png = await renderer({
        title: board.fields?.title || board.name,
        body: board.fields?.body || '',
      });
    } else if (board.template === 'photos') {
      const album = (config.albums || []).find((a) => a.id === board.fields?.albumId);
      const file = pickAlbumImage(album);
      let imageBuffer = null;
      if (album && file) {
        imageBuffer = await store.getBytes(`albums/${album.id}/${file}`);
      }
      png = await renderer({ imageBuffer, albumName: album?.name || '' });
    }

    const key = faceKey(board.id);
    await store.putBytes(key, png, 'image/png');
    console.log(`uploaded ${key} (${png.length} bytes)`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
