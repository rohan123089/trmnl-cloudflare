export const A = {};

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-a]');
  if (!t) return;
  const fn = A[t.dataset.a];
  if (fn) {
    e.preventDefault();
    fn(t, e);
  }
});

let toastTimer;
export function toast(msg, bad = false) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast on' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = 'toast'), bad ? 5000 : 2800);
}

let scrim = null;
let sheet = null;
export function openSheet(html) {
  closeSheet(true);
  scrim = document.createElement('div');
  scrim.className = 'scrim';
  sheet = document.createElement('div');
  sheet.className = 'sheet';
  sheet.innerHTML = '<div class="grab"></div>' + html;
  document.body.append(scrim, sheet);
  scrim.onclick = () => closeSheet();
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      scrim?.classList.add('on');
      sheet?.classList.add('on');
    })
  );
  return sheet;
}
export function setSheet(html) {
  if (sheet) sheet.innerHTML = '<div class="grab"></div>' + html;
}
export function sheetEl() {
  return sheet;
}
export function closeSheet(instant = false) {
  const s = sheet;
  const c = scrim;
  sheet = scrim = null;
  if (!s) return;
  if (instant === true) {
    s.remove();
    c.remove();
    return;
  }
  s.classList.remove('on');
  c.classList.remove('on');
  setTimeout(() => {
    s.remove();
    c.remove();
  }, 480);
}
A.close = () => closeSheet();

export function ago(ms) {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60}m ago` : `${Math.floor(h / 24)}d ago`;
}

export function span(mins) {
  mins = Math.round(mins);
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function clockAt(ms) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function hhmm12(s) {
  const [h, m] = String(s).split(':').map(Number);
  if (s === '23:59') return 'midnight';
  const ap = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${ap}`;
}

export const ICONS = {
  gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};
