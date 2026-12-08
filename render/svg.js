import sharp from 'sharp';

export const W = 800;
export const H = 600;

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function svgToPng(svg) {
  return sharp(Buffer.from(svg), { density: 150 })
    .resize(W, H, { fit: 'fill' })
    .png({ palette: true, colors: 16 })
    .toBuffer();
}

export function frame(inner, { title } = {}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="100%" height="100%" fill="#ffffff"/>
  ${title ? `<text x="24" y="42" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="700" fill="#000">${esc(title)}</text>` : ''}
  ${inner}
</svg>`;
}
