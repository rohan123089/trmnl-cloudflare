import sharp from 'sharp';
import { W, H, FONT, esc } from '../shared/faces/frame.js';

export async function svgToPng(svg) {
  return sharp(Buffer.from(svg), { density: 150 })
    .resize(W, H, { fit: 'fill' })
    .grayscale()
    .png({ palette: true, colors: 16 })
    .toBuffer();
}

export async function photoToPng(imageBuffer, caption = '') {
  let img = sharp(imageBuffer)
    .rotate()
    .resize(W, H, { fit: 'cover', position: 'attention' })
    .grayscale()
    .normalise();
  if (caption) {
    const bar = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <rect x="0" y="${H - 44}" width="${W}" height="44" fill="#fff"/>
      <text x="18" y="${H - 14}" font-family="${FONT}" font-size="22" fill="#000">${esc(caption)}</text></svg>`);
    img = sharp(await img.png().toBuffer()).composite([{ input: bar, top: 0, left: 0 }]);
  }
  return img.png({ palette: true, colors: 16, dither: 1.0 }).toBuffer();
}
