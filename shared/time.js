/** America/Chicago wall-clock helpers, usable in Node, Workers and browsers. */
export const TZ = 'America/Chicago';
const DOWS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function chicagoParts(date = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hour12: false,
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value])
  );
  const h = Number(p.hour) % 24;
  const mi = Number(p.minute);
  return {
    y: Number(p.year),
    mo: Number(p.month),
    d: Number(p.day),
    h,
    mi,
    minutes: h * 60 + mi,
    dow: DOWS.indexOf(p.weekday),
  };
}

export function chicagoYMD(now = new Date()) {
  const { y, mo, d } = chicagoParts(now);
  return { y, mo, d };
}

export function chicagoDateLabel(now = new Date()) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TZ,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(now);
}

/** Whole days from Chicago-today to a YYYY-MM-DD string (negative = past). */
export function daysUntil(ymd, now = new Date()) {
  const m = String(ymd || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const t = chicagoYMD(now);
  const a = Date.UTC(t.y, t.mo - 1, t.d);
  const b = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Math.round((b - a) / 86400000);
}
