import { frame, esc, svgToPng } from '../svg.js';

export async function renderText({ title = '', body = '' }) {
  const lines = String(body || '')
    .split(/\r?\n/)
    .flatMap((line) => wrap(line, 42));
  const textNodes = lines.slice(0, 14).map((line, i) => {
    return `<text x="48" y="${140 + i * 32}" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" fill="#000">${esc(line)}</text>`;
  });

  const svg = frame(
    `
    <text x="48" y="80" font-family="DejaVu Sans, Arial, sans-serif" font-size="36" font-weight="700" fill="#000">${esc(title || 'Note')}</text>
    <line x1="48" y1="96" x2="752" y2="96" stroke="#000" stroke-width="2"/>
    ${textNodes.join('\n')}
    `,
    {}
  );
  return svgToPng(svg);
}

function wrap(line, width) {
  if (!line) return [''];
  const words = line.split(/\s+/);
  const out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width) {
      if (cur) out.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
