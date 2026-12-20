/** Draws a board in the phone browser into the exact PNG the Nook will show. */
import { W, H, FONT } from '../shared/faces/frame.js';
import { boardSvg } from '../shared/faces/index.js';
import { encodeGrayPng, toSixteenLevels } from '../shared/png.js';
import { pickPhotoIndex } from '../shared/config.js';
import { S } from './state.js';

function grayFromCanvas(canvas) {
  const { data } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H);
  const g = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < data.length; i += 4, j++) {
    g[j] = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
  }
  return g;
}

function newCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  return { c, ctx };
}

async function svgPng(svg) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((ok, bad) => {
      img.onload = ok;
      img.onerror = () => bad(new Error('Could not draw this board'));
      img.src = url;
    });
    const { c, ctx } = newCanvas();
    ctx.drawImage(img, 0, 0, W, H);
    return encodeGrayPng(toSixteenLevels(grayFromCanvas(c), W, H), W, H);
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function photoPng(board) {
  const album = S.cfg.albums.find((a) => a.id === board.fields?.albumId);
  const i = pickPhotoIndex(album?.images?.length || 0);
  const { c, ctx } = newCanvas();
  if (i < 0) {
    ctx.fillStyle = '#000';
    ctx.font = `28px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(album ? 'No photos in this album yet' : 'Pick an album', W / 2, H / 2);
    return encodeGrayPng(toSixteenLevels(grayFromCanvas(c), W, H), W, H);
  }
  const res = await fetch(
    `/admin/api/album-image/${encodeURIComponent(album.id)}/${encodeURIComponent(album.images[i])}`,
    { credentials: 'same-origin' }
  );
  if (!res.ok) throw new Error('Could not load the photo');
  const bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'from-image' });
  const k = Math.max(W / bmp.width, H / bmp.height);
  const w = bmp.width * k;
  const h = bmp.height * k;
  ctx.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
  const gray = grayFromCanvas(c);
  // stretch contrast between the 1st and 99th percentile, then dither to 16 levels
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.01; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.01; hi--);
  const span = Math.max(40, hi - lo);
  for (let k2 = 0; k2 < gray.length; k2++) gray[k2] = Math.max(0, Math.min(255, ((gray[k2] - lo) * 255) / span));
  toSixteenLevels(gray, W, H, true);
  const caption = board.fields?.caption;
  if (caption) {
    const out = newCanvas();
    const px = new ImageData(W, H);
    for (let p = 0; p < gray.length; p++) {
      px.data[p * 4] = px.data[p * 4 + 1] = px.data[p * 4 + 2] = gray[p];
      px.data[p * 4 + 3] = 255;
    }
    out.ctx.putImageData(px, 0, 0);
    out.ctx.fillStyle = '#fff';
    out.ctx.fillRect(0, H - 44, W, 44);
    out.ctx.fillStyle = '#000';
    out.ctx.font = `22px ${FONT}`;
    out.ctx.fillText(caption, 18, H - 14);
    return encodeGrayPng(toSixteenLevels(grayFromCanvas(out.c), W, H), W, H);
  }
  return encodeGrayPng(gray, W, H);
}

export async function renderBoardPng(board) {
  if (board.template === 'photos') return photoPng(board);
  return svgPng(boardSvg(board, S.data || {}));
}
