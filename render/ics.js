function unfold(ics) {
  return ics.replace(/\r?\n[ \t]/g, '');
}

function parseIcsDate(raw) {
  raw = String(raw || '').trim();
  let m = raw.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3]), allDay: true };
  m = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (m) {
    const utc = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
    return { date: utc, allDay: false, utc: true };
  }
  m = raw.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]), allDay: false };
  return null;
}

function chicagoDayBounds(now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  // Construct a local Date representing Chicago midnight via formatter trick:
  // use noon UTC estimate then adjust — simpler: format and rebuild in local if machine is Chicago,
  // else approximate with offset from a known formatter.
  const y = Number(parts.year);
  const mo = Number(parts.month);
  const d = Number(parts.day);
  // Find a UTC instant that is midnight Chicago for that calendar day by binary-ish search:
  let guess = Date.UTC(y, mo - 1, d, 6, 0, 0); // CST/CDT around midnight–6
  for (let i = 0; i < 48; i++) {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
        .formatToParts(new Date(guess))
        .map((x) => [x.type, x.value])
    );
    const sameDay = Number(p.year) === y && Number(p.month) === mo && Number(p.day) === d;
    const mins = Number(p.hour === '24' ? 0 : p.hour) * 60 + Number(p.minute);
    if (sameDay && mins === 0) break;
    if (!sameDay) {
      guess += (Number(p.day) < d ? 1 : -1) * 3600e3;
    } else {
      guess -= mins * 60e3;
    }
  }
  const start = new Date(guess);
  const end = new Date(guess + 24 * 3600e3);
  return { start, end, y, mo, d };
}

function toChicagoParts(date) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return fmt.format(date);
}

export async function fetchTodayEvents(icsUrls, { maxEvents = 12 } = {}) {
  const { start, end } = chicagoDayBounds();
  const events = [];
  const seen = new Set();

  for (const entry of icsUrls) {
    const url = typeof entry === 'string' ? entry : entry.url;
    const calName = typeof entry === 'string' ? '' : entry.name || '';
    if (!url) continue;
    const res = await fetch(url);
    if (!res.ok) continue;
    const ics = unfold(await res.text());
    for (const block of ics.split(/(?=BEGIN:VEVENT)/)) {
      if (!block.includes('BEGIN:VEVENT')) continue;
      if (/^STATUS:CANCELLED/m.test(block)) continue;
      const sm = block.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
      if (!sm) continue;
      const title = sm[1].trim().replace(/\\,/g, ',').replace(/\\n/g, ' ');
      let allDay = false;
      let startDate = null;
      let dm = block.match(/^DTSTART;VALUE=DATE:(\d{8})/m);
      if (dm) {
        const p = parseIcsDate(dm[1]);
        allDay = true;
        startDate = p.date;
      } else {
        dm = block.match(/^DTSTART[^:]*:([0-9TZ]+)/m);
        if (!dm) continue;
        const p = parseIcsDate(dm[1]);
        if (!p) continue;
        allDay = p.allDay;
        startDate = p.date;
      }
      // Day filter: all-day DATE is local calendar day; timed use instant range
      if (allDay) {
        if (startDate < start || startDate >= end) continue;
      } else {
        if (startDate < start || startDate >= end) continue;
      }
      const key = `${allDay ? 'd' : startDate.toISOString()}|${title}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push({ title, start: startDate, allDay, calName });
    }
  }

  events.sort((a, b) => {
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.start - b.start;
  });

  return events.slice(0, maxEvents).map((e) => ({
    ...e,
    timeLabel: e.allDay ? 'All day' : toChicagoParts(e.start),
  }));
}

export function chicagoDateLabel(now = new Date()) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(now);
}

export function chicagoYMD(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value])
  );
  return {
    y: Number(parts.year),
    mo: Number(parts.month),
    d: Number(parts.day),
  };
}
