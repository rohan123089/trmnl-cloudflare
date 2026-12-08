import { frame, esc, svgToPng } from '../svg.js';
import { chicagoDateLabel } from '../ics.js';

export async function renderAgenda({ events, weather }) {
  const date = chicagoDateLabel();
  const wx = weather
    ? `${weather.temp}°F · ${weather.condition}`
    : '';

  let y = 78;
  const lines = [];
  if (!events.length) {
    lines.push(`<text x="28" y="${y + 24}" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" fill="#000">No events today</text>`);
  } else {
    for (const e of events.slice(0, 10)) {
      const title = e.title.length > 36 ? e.title.slice(0, 34) + '…' : e.title;
      lines.push(`
        <rect x="28" y="${y}" width="18" height="40" fill="#000"/>
        <text x="58" y="${y + 16}" font-family="DejaVu Sans, Arial, sans-serif" font-size="16" font-weight="700" fill="#000">${esc(e.timeLabel)}</text>
        <text x="58" y="${y + 36}" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" fill="#000">${esc(title)}</text>
        <line x1="58" y1="${y + 46}" x2="520" y2="${y + 46}" stroke="#000" stroke-width="1"/>
      `);
      y += 52;
      if (y > 560) break;
    }
  }

  // Mini month on the right is intentionally omitted here — Agenda is event-first.
  const svg = frame(
    `
    <text x="24" y="42" font-family="DejaVu Sans, Arial, sans-serif" font-size="26" font-weight="700" fill="#000">${esc(date)}</text>
    <text x="520" y="42" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" text-anchor="start" fill="#000">${esc(wx)}</text>
    <line x1="24" y1="56" x2="776" y2="56" stroke="#000" stroke-width="2"/>
    ${lines.join('\n')}
    `,
    {}
  );
  return svgToPng(svg);
}
