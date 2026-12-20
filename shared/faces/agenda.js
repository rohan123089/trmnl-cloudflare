import { frame, esc } from './frame.js';
import { chicagoDateLabel, chicagoYMD } from '../time.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function minutesOfDay(ev) {
  if (ev.allDay) return 0;
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .formatToParts(ev.start)
      .map((p) => [p.type, p.value])
  );
  let h = Number(parts.hour);
  if (h === 24) h = 0;
  return h * 60 + Number(parts.minute);
}

function wrapTitle(title, maxChars, maxLines = 2) {
  const words = String(title || '').split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    } else {
      cur = next;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (words.join(' ').length > lines.join(' ').length) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length > 3) {
      lines[last] = lines[last].slice(0, Math.max(1, maxChars - 1)) + '…';
    }
  }
  return lines.length ? lines : [''];
}

function miniMonthSvg() {
  const { y, mo, d } = chicagoYMD();
  const first = new Date(y, mo - 1, 1);
  const startDow = first.getDay();
  const daysInMonth = new Date(y, mo, 0).getDate();

  const originX = 520;
  const originY = 200;
  const cellW = 36;
  const cellH = 32;

  const parts = [];
  parts.push(
    `<text x="${originX}" y="175" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="#000">${esc(MONTHS[mo - 1])} ${y}</text>`
  );
  for (let i = 0; i < 7; i++) {
    parts.push(
      `<text x="${originX + i * cellW + cellW / 2}" y="${originY - 8}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="12" font-weight="700" fill="#000">${DOW[i]}</text>`
    );
  }

  let day = 1;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 7; col++) {
      const idx = row * 7 + col;
      const x = originX + col * cellW;
      const yCell = originY + row * cellH;
      parts.push(
        `<rect x="${x}" y="${yCell}" width="${cellW}" height="${cellH}" fill="none" stroke="#000" stroke-width="1"/>`
      );
      if (idx >= startDow && day <= daysInMonth) {
        const isToday = day === d;
        if (isToday) {
          parts.push(
            `<rect x="${x + 2}" y="${yCell + 2}" width="${cellW - 4}" height="${cellH - 4}" fill="#000"/>`
          );
          parts.push(
            `<text x="${x + cellW / 2}" y="${yCell + 22}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" font-weight="700" fill="#fff">${day}</text>`
          );
        } else {
          parts.push(
            `<text x="${x + cellW / 2}" y="${yCell + 22}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="#000">${day}</text>`
          );
        }
        day++;
      }
    }
  }
  return parts.join('\n');
}

export function agendaSvg({ events = [], weather = null } = {}) {
  events = events.map((e) => ({ ...e, start: new Date(e.start) }));
  const date = chicagoDateLabel();
  const wx = weather ? `${weather.temp}°F` : '';
  const wx2 = weather ? weather.condition : '';

  const ordered = [...events].sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.start - b.start;
  });

  const blockX = 16;
  const blockW = 480;
  const areaTop = 70;
  const areaBottom = 585;
  const blockH = 48;
  const minGap = 6;
  const n = ordered.length;

  const eventNodes = [];
  if (!n) {
    eventNodes.push(
      `<text x="28" y="220" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" fill="#000">No events today</text>`
    );
  } else {
    const usable = areaBottom - areaTop;
    const gapBudget = Math.max(0, usable - n * blockH);
    const gapMinutes = [];
    let gapSum = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = ordered[i];
      const b = ordered[i + 1];
      let mins;
      if (a.allDay && !b.allDay) mins = 60;
      else if (a.allDay || b.allDay) mins = 30;
      else mins = Math.max(5, minutesOfDay(b) - minutesOfDay(a));
      gapMinutes.push(mins);
      gapSum += mins;
    }

    const gaps = [];
    let assigned = 0;
    for (let i = 0; i < n - 1; i++) {
      if (i === n - 2) {
        gaps.push(Math.max(minGap, gapBudget - assigned));
      } else if (gapSum <= 0) {
        const g = Math.max(minGap, Math.floor(gapBudget / Math.max(1, n - 1)));
        gaps.push(g);
        assigned += g;
      } else {
        const g = Math.max(minGap, Math.floor((gapMinutes[i] / gapSum) * gapBudget));
        gaps.push(g);
        assigned += g;
      }
    }

    let y = areaTop;
    for (let i = 0; i < n; i++) {
      const e = ordered[i];
      const titleLines = wrapTitle(e.title, 42, 2);
      const time = e.timeLabel || (e.allDay ? 'All day' : '');

      eventNodes.push(`
        <rect x="${blockX}" y="${y + 4}" width="20" height="40" fill="#000"/>
        <text x="${blockX + 28}" y="${y + 16}" font-family="DejaVu Sans, Arial, sans-serif" font-size="15" font-weight="700" fill="#000">${esc(time)}</text>
        <text x="${blockX + 28}" y="${y + 34}" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="700" fill="#000">${esc(titleLines[0] || '')}</text>
        ${
          titleLines[1]
            ? `<text x="${blockX + 28}" y="${y + 50}" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="#000">${esc(titleLines[1])}</text>`
            : ''
        }
        <line x1="${blockX + 28}" y1="${y + blockH - 4}" x2="${blockX + blockW - 20}" y2="${y + blockH - 4}" stroke="#000" stroke-width="1"/>
      `);

      y += blockH;
      if (i < n - 1) y += gaps[i];
    }
  }

  const svg = frame(
    `
    <text x="16" y="42" font-family="DejaVu Sans, Arial, sans-serif" font-size="24" font-weight="700" fill="#000">${esc(date)}</text>
    <text x="640" y="36" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="700" fill="#000">${esc(wx)}</text>
    <text x="640" y="58" font-family="DejaVu Sans, Arial, sans-serif" font-size="14" fill="#000">${esc(wx2)}</text>
    <line x1="16" y1="64" x2="500" y2="64" stroke="#000" stroke-width="2"/>
    ${eventNodes.join('\n')}
    ${miniMonthSvg()}
    `,
    {}
  );
  return svg;
}
