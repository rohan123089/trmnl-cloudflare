import { agendaSvg } from './agenda.js';
import { monthSvg } from './month.js';
import { textSvg } from './text.js';
import { countdownSvg } from './countdown.js';
import { checklistSvg } from './checklist.js';

/** SVG for every template except photos (photos are raster work done per platform). */
export function boardSvg(board, data = {}) {
  const f = board.fields || {};
  switch (board.template) {
    case 'agenda':
      return agendaSvg({ events: data.events || [], weather: data.weather || null });
    case 'month':
      return monthSvg({ weather: data.weather || null });
    case 'text':
      return textSvg({ title: f.title || board.name, body: f.body || '' });
    case 'countdown':
      return countdownSvg({ title: f.title || board.name, date: f.date, note: f.note });
    case 'checklist':
      return checklistSvg({ title: f.title || board.name, items: f.items });
    default:
      return null;
  }
}
