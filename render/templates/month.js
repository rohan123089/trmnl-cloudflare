import { frame, esc, svgToPng, W, H } from '../svg.js';
import { chicagoYMD } from '../ics.js';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export async function renderMonth({ weather }) {
  const { y, mo, d } = chicagoYMD();
  const first = new Date(y, mo - 1, 1);
  const startDow = first.getDay();
  const daysInMonth = new Date(y, mo, 0).getDate();
  const wx = weather ? `${weather.temp}°F  ${weather.condition}` : '';

  const originX = 40;
  const originY = 110;
  const cellW = 100;
  const cellH = 70;

  const cells = [];
  for (let i = 0; i < 7; i++) {
    cells.push(
      `<text x="${originX + i * cellW + cellW / 2}" y="${originY - 16}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="18" font-weight="700" fill="#000">${DOW[i]}</text>`
    );
  }

  let day = 1;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 7; col++) {
      const idx = row * 7 + col;
      const x = originX + col * cellW;
      const yCell = originY + row * cellH;
      cells.push(`<rect x="${x}" y="${yCell}" width="${cellW}" height="${cellH}" fill="none" stroke="#000" stroke-width="1"/>`);
      if (idx >= startDow && day <= daysInMonth) {
        const isToday = day === d;
        if (isToday) {
          cells.push(`<rect x="${x + 4}" y="${yCell + 4}" width="${cellW - 8}" height="${cellH - 8}" fill="#000"/>`);
          cells.push(
            `<text x="${x + cellW / 2}" y="${yCell + 42}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" font-weight="700" fill="#fff">${day}</text>`
          );
        } else {
          cells.push(
            `<text x="${x + cellW / 2}" y="${yCell + 42}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="28" fill="#000">${day}</text>`
          );
        }
        day++;
      }
    }
  }

  const svg = frame(
    `
    <text x="40" y="48" font-family="DejaVu Sans, Arial, sans-serif" font-size="32" font-weight="700" fill="#000">${esc(MONTHS[mo - 1])} ${y}</text>
    <text x="${W - 40}" y="48" text-anchor="end" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" fill="#000">${esc(wx)}</text>
    ${cells.join('\n')}
    `,
    {}
  );
  return svgToPng(svg);
}
