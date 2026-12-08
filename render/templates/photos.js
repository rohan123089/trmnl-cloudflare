import sharp from 'sharp';
import { W, H, svgToPng, frame, esc } from '../svg.js';

export async function renderPhotos({ imageBuffer, albumName = '' }) {
  if (!imageBuffer) {
    return svgToPng(
      frame(
        `<text x="400" y="300" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" fill="#000">${esc(albumName || 'No photos in album')}</text>`,
        {}
      )
    );
  }

  const fitted = await sharp(imageBuffer)
    .rotate()
    .resize(W, H, { fit: 'cover', position: 'attention' })
    .grayscale()
    .png({ palette: true, colors: 16 })
    .toBuffer();

  // Subtle label bar at bottom
  const label = await sharp({
    create: {
      width: W,
      height: 36,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  if (!albumName) return fitted;

  const labeled = await sharp(fitted)
    .composite([
      { input: label, top: H - 36, left: 0 },
    ])
    .png()
    .toBuffer();

  // Draw album name via SVG overlay
  const overlaySvg = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect x="0" y="${H - 36}" width="${W}" height="36" fill="#fff"/>
  <text x="16" y="${H - 12}" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#000">${esc(albumName)}</text>
</svg>`);
  const overlay = await sharp(overlaySvg).png().toBuffer();
  return sharp(fitted).composite([{ input: overlay, top: 0, left: 0 }]).png().toBuffer();
}
