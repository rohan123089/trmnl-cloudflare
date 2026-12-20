import { frame, esc, wrap, FONT } from './frame.js';
import { daysUntil } from '../time.js';

export function countdownSvg({ title = '', date = '', note = '' } = {}) {
  const n = daysUntil(date);
  let big = '—';
  let unit = 'pick a date';
  if (n !== null) {
    if (n > 0) {
      big = String(n);
      unit = n === 1 ? 'day to go' : 'days to go';
    } else if (n === 0) {
      big = 'Today';
      unit = '';
    } else {
      big = String(-n);
      unit = n === -1 ? 'day ago' : 'days ago';
    }
  }
  const size = big.length > 4 ? 150 : 230;
  const titleLines = wrap(title || 'Countdown', 30).slice(0, 2);
  const nodes = titleLines.map(
    (l, i) =>
      `<text x="400" y="${86 + i * 44}" text-anchor="middle" font-family="${FONT}" font-size="38" font-weight="700" fill="#000">${esc(l)}</text>`
  );
  const dateLabel = n === null ? '' : formatYMD(date);
  return frame(`
    ${nodes.join('\n')}
    <line x1="260" y1="${titleLines.length > 1 ? 150 : 106}" x2="540" y2="${titleLines.length > 1 ? 150 : 106}" stroke="#000" stroke-width="3"/>
    <text x="400" y="${titleLines.length > 1 ? 380 : 360}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="700" fill="#000">${esc(big)}</text>
    <text x="400" y="${titleLines.length > 1 ? 440 : 424}" text-anchor="middle" font-family="${FONT}" font-size="34" fill="#000">${esc(unit)}</text>
    <text x="400" y="510" text-anchor="middle" font-family="${FONT}" font-size="24" fill="#000">${esc(dateLabel)}</text>
    ${note ? `<text x="400" y="552" text-anchor="middle" font-family="${FONT}" font-size="20" fill="#000">${esc(note)}</text>` : ''}
  `);
}

function formatYMD(ymd) {
  const m = String(ymd).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}
