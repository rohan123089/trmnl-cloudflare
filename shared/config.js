/** Config model (v2), schedule resolution and migration. Pure functions. */
import { chicagoParts } from './time.js';

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export function defaultConfig() {
  return {
    version: 2,
    boards: [
      { id: 'board-agenda', name: 'Today', template: 'agenda', fields: {} },
      { id: 'board-month', name: 'Month', template: 'month', fields: {} },
    ],
    albums: [],
    schedules: [
      { id: 'sched-everyday', name: 'Everyday', defaultBoardId: 'board-agenda', rows: [] },
    ],
    activeScheduleId: 'sched-everyday',
    override: null, // { boardId, until: ISO | null }
    refreshMinutes: 60,
  };
}

/** Upgrade older configs in place-safe fashion (returns a new object). */
export function migrateConfig(raw) {
  const base = defaultConfig();
  if (!raw || typeof raw !== 'object') return base;
  if (raw.version === 2) {
    return { ...base, ...raw, boards: raw.boards?.length ? raw.boards : base.boards };
  }
  // v1: flat schedule + defaultBoardId
  const boards = raw.boards?.length ? raw.boards : base.boards;
  const rows = (raw.schedule || [])
    .filter((r) => !(r.start === '00:00' && r.end === '23:59'))
    .map((r, i) => ({
      id: r.id || `row-${i}`,
      boardId: r.boardId,
      start: r.start,
      end: r.end,
      days: ALL_DAYS,
    }));
  const allDay = (raw.schedule || []).find((r) => r.start === '00:00' && r.end === '23:59');
  const defaultBoardId = allDay?.boardId || raw.defaultBoardId || boards[0].id;
  return {
    ...base,
    boards,
    albums: raw.albums || [],
    schedules: [{ id: 'sched-everyday', name: 'Everyday', defaultBoardId, rows }],
    activeScheduleId: 'sched-everyday',
    override: raw.override || null,
  };
}

export function parseHHMM(s) {
  const m = String(s || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function endMinutes(end) {
  return end === '23:59' || end === '24:00' ? 1440 : parseHHMM(end);
}

/** Is a block live at (dow, minutes)? Overnight blocks belong to their start day. */
export function windowActive(row, dow, minutes) {
  const days = row.days?.length ? row.days : ALL_DAYS;
  const a = parseHHMM(row.start);
  const b = endMinutes(row.end);
  if (a === b) return days.includes(dow);
  if (a < b) return days.includes(dow) && minutes >= a && minutes < b;
  return (days.includes(dow) && minutes >= a) || (days.includes((dow + 6) % 7) && minutes < b);
}

export function activeSchedule(cfg) {
  return cfg.schedules.find((s) => s.id === cfg.activeScheduleId) || cfg.schedules[0];
}

function hasBoard(cfg, id) {
  return cfg.boards.some((b) => b.id === id);
}

/** Board the schedule alone would show at a wall-clock moment (ignores override). */
export function scheduledBoardAt(cfg, dow, minutes) {
  const sched = activeSchedule(cfg);
  const hit = (sched?.rows || []).find(
    (r) => hasBoard(cfg, r.boardId) && windowActive(r, dow, minutes)
  );
  if (hit) return hit.boardId;
  if (sched && hasBoard(cfg, sched.defaultBoardId)) return sched.defaultBoardId;
  return cfg.boards[0]?.id || null;
}

export function overrideLive(cfg, now = new Date()) {
  const o = cfg.override;
  if (!o?.boardId || !hasBoard(cfg, o.boardId)) return false;
  return !o.until || Date.parse(o.until) > now.getTime();
}

export function resolveBoardId(cfg, now = new Date()) {
  if (overrideLive(cfg, now)) return cfg.override.boardId;
  const { dow, minutes } = chicagoParts(now);
  return scheduledBoardAt(cfg, dow, minutes);
}

/** Minutes from now until the scheduled board changes (null if never within a week). */
export function minutesToNextChange(cfg, now = new Date()) {
  const { dow, minutes } = chicagoParts(now);
  const current = scheduledBoardAt(cfg, dow, minutes);
  const sched = activeSchedule(cfg);
  const marks = new Set([0]);
  for (const r of sched?.rows || []) {
    marks.add(parseHHMM(r.start));
    marks.add(endMinutes(r.end) % 1440);
  }
  const candidates = [];
  for (let day = 0; day <= 7; day++) {
    for (const t of marks) {
      const delta = day * 1440 + t - minutes;
      if (delta > 0) candidates.push({ delta, dow: (dow + day) % 7, t });
    }
  }
  candidates.sort((x, y) => x.delta - y.delta);
  for (const c of candidates) {
    const next = scheduledBoardAt(cfg, c.dow, c.t);
    if (next !== current) return { minutes: c.delta, boardId: next };
  }
  return null;
}

export function faceKey(boardId) {
  return `faces/${boardId}.png`;
}

/** Stable photo choice shared by the phone and the hourly renderer. */
export function pickPhotoIndex(count, now = new Date()) {
  if (!count) return -1;
  const { y, mo, d, h } = chicagoParts(now);
  return (y * 400 + mo * 32 + d * 24 + h) % count;
}
