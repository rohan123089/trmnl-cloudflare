import { frame, esc, wrap, FONT } from './frame.js';

export function textSvg({ title = '', body = '' } = {}) {
  const lines = String(body || '')
    .split(/\r?\n/)
    .flatMap((l) => wrap(l, 42))
    .slice(0, 14);
  const nodes = lines.map(
    (line, i) =>
      `<text x="48" y="${140 + i * 32}" font-family="${FONT}" font-size="24" fill="#000">${esc(line)}</text>`
  );
  return frame(`
    <text x="48" y="80" font-family="${FONT}" font-size="36" font-weight="700" fill="#000">${esc(title || 'Note')}</text>
    <line x1="48" y1="96" x2="752" y2="96" stroke="#000" stroke-width="2"/>
    ${nodes.join('\n')}
  `);
}
