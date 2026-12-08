/** Default + schedule helpers (America/Chicago wall clock). */

export function defaultConfig() {
  const agendaId = 'board-agenda';
  return {
    version: 1,
    defaultBoardId: agendaId,
    boards: [
      {
        id: agendaId,
        name: 'Home',
        template: 'agenda',
        fields: {},
      },
    ],
    albums: [],
    schedule: [
      // Always Home until user edits
      { id: 'sched-1', boardId: agendaId, start: '00:00', end: '23:59' },
    ],
    override: null, // { boardId, until: ISO string | null }
  };
}

export function parseHHMM(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Chicago local minutes-of-day from a Date (UTC instant). */
export function chicagoMinutesNow(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  let h = Number(parts.hour);
  if (h === 24) h = 0;
  return h * 60 + Number(parts.minute);
}

/**
 * Windows may wrap overnight (e.g. 23:00–05:00).
 * end === '23:59' is treated as inclusive through end of day.
 */
export function windowContains(start, end, minutes) {
  const a = parseHHMM(start);
  let b = parseHHMM(end);
  if (end === '23:59') b = 24 * 60;
  if (a === b) return true;
  if (a < b) return minutes >= a && minutes < b;
  return minutes >= a || minutes < b;
}

export function resolveBoardId(config, now = new Date()) {
  if (config.override?.boardId) {
    const until = config.override.until ? Date.parse(config.override.until) : null;
    if (!until || until > now.getTime()) {
      if (config.boards.some((b) => b.id === config.override.boardId)) {
        return config.override.boardId;
      }
    }
  }
  const mins = chicagoMinutesNow(now);
  const hit = (config.schedule || []).find((row) =>
    windowContains(row.start, row.end, mins) &&
    config.boards.some((b) => b.id === row.boardId)
  );
  if (hit) return hit.boardId;
  if (config.defaultBoardId && config.boards.some((b) => b.id === config.defaultBoardId)) {
    return config.defaultBoardId;
  }
  return config.boards[0]?.id || null;
}

export function faceKey(boardId) {
  return `faces/${boardId}.png`;
}
