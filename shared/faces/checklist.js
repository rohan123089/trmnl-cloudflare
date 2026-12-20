import { frame, esc, wrap, FONT } from './frame.js';

export function checklistSvg({ title = '', items = '' } = {}) {
  const rows = String(items || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((l) => {
      const done = /^(x|\[x\])\s+/i.test(l);
      return { done, text: l.replace(/^(x|\[x\])\s+/i, '') };
    });
  const step = rows.length > 7 ? 46 : 56;
  const nodes = rows.map((r, i) => {
    const y = 150 + i * step;
    const line = wrap(r.text, 44)[0];
    return `
      <rect x="48" y="${y - 26}" width="30" height="30" fill="${r.done ? '#000' : '#fff'}" stroke="#000" stroke-width="3"/>
      ${r.done ? `<path d="M54 ${y - 10} l7 8 l12 -17" stroke="#fff" stroke-width="4" fill="none"/>` : ''}
      <text x="100" y="${y - 2}" font-family="${FONT}" font-size="28" fill="${r.done ? '#555' : '#000'}"${r.done ? ' text-decoration="line-through"' : ''}>${esc(line)}</text>`;
  });
  const left = rows.filter((r) => !r.done).length;
  return frame(`
    <text x="48" y="80" font-family="${FONT}" font-size="38" font-weight="700" fill="#000">${esc(title || 'Checklist')}</text>
    <text x="752" y="80" text-anchor="end" font-family="${FONT}" font-size="22" fill="#000">${rows.length ? `${left} left` : ''}</text>
    <line x1="48" y1="98" x2="752" y2="98" stroke="#000" stroke-width="3"/>
    ${nodes.join('\n') || `<text x="48" y="170" font-family="${FONT}" font-size="26" fill="#000">Nothing on the list</text>`}
  `);
}
