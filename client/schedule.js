import { api } from './api.js';
import { S, apply, boardById, boardIndex } from './state.js';
import { scheduledBoardAt, ALL_DAYS } from '../shared/config.js';
import { A, esc, toast, openSheet, closeSheet, hhmm12 } from './ui.js';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const sel = () => S.cfg.schedules.find((s) => s.id === S.schedSel) || S.cfg.schedules[0];
const pat = (id) => 'p' + (boardIndex(id) % 6);

function dayText(days) {
  const d = [...(days || ALL_DAYS)].sort();
  if (d.length === 7) return 'Every day';
  if (d.join() === '1,2,3,4,5') return 'Weekdays';
  if (d.join() === '0,6') return 'Weekends';
  return ORDER.filter((x) => d.includes(x)).map((x) => NAMES[x]).join(' ');
}

function segments(s, dow) {
  const cfg = { ...S.cfg, activeScheduleId: s.id };
  const out = [];
  for (let m = 0; m < 1440; m += 10) {
    const id = scheduledBoardAt(cfg, dow, m);
    const last = out[out.length - 1];
    if (last && last.id === id) last.w += 10;
    else out.push({ id, w: 10 });
  }
  return out;
}

export function renderSchedule() {
  const s = sel();
  const live = s.id === S.cfg.activeScheduleId;
  const nowMin = (() => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: 'numeric', hour12: false, weekday: 'short' })
        .formatToParts(new Date()).map((x) => [x.type, x.value])
    );
    return { m: (Number(p.hour) % 24) * 60 + Number(p.minute), dow: NAMES.indexOf(p.weekday) };
  })();
  const used = new Set();
  const rows = ORDER.map((dow) => {
    const segs = segments(s, dow);
    segs.forEach((g) => used.add(g.id));
    return `<div class="wk ${dow === nowMin.dow ? 'today' : ''}"><span>${NAMES[dow]}</span>
      <div class="bar24">${segs.map((g) => `<i class="${pat(g.id)}" style="width:${(g.w / 1440) * 100}%"></i>`).join('')}
      ${dow === nowMin.dow && live ? `<b class="now" style="left:${(nowMin.m / 1440) * 100}%"></b>` : ''}</div></div>`;
  }).join('');

  return `<div class="view">
    <div class="top"><div><p class="kicker">When each board shows</p><h1>Schedule</h1></div></div>
    <div class="sched-chips">${S.cfg.schedules
      .map((x) => `<button class="${x.id === s.id ? 'on' : ''} ${x.id === S.cfg.activeScheduleId ? 'live' : ''}" data-a="sel-sched" data-id="${esc(x.id)}">${esc(x.name)}</button>`)
      .join('')}<button data-a="new-sched">+ New</button></div>
    <div class="row between" style="margin-top:12px">
      <input type="text" id="schedName" value="${esc(s.name)}" style="margin:0;flex:1" aria-label="Schedule name">
      ${live ? '<span class="muted" style="white-space:nowrap">Live now</span>' : '<button class="btn accent small" data-a="activate">Load this</button>'}
    </div>
    <div class="week">${rows}
      <div class="ticks"><span></span><div><span>12a</span><span>6a</span><span>12p</span><span>6p</span><span>12a</span></div></div>
    </div>
    <div class="legend">${[...used].map((id) => `<span><i class="${pat(id)}"></i>${esc(boardById(id)?.name || '')}</span>`).join('')}</div>
    <h2>Otherwise show</h2>
    <select id="defBoard">${S.cfg.boards.map((b) => `<option value="${esc(b.id)}" ${b.id === s.defaultBoardId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
    <h2>Time blocks</h2>
    <p class="muted" style="margin:-6px 0 4px">If blocks overlap, the one higher in the list wins.</p>
    ${s.rows
      .map(
        (r, i) => `<div class="block" data-a="edit-block" data-i="${i}" role="button">
          <span class="sw ${pat(r.boardId)}"></span>
          <div><b>${esc(boardById(r.boardId)?.name || '?')}</b><small>${hhmm12(r.start)} – ${hhmm12(r.end)} · ${dayText(r.days)}</small></div>
          <div class="mv"><span data-a="mv" data-i="${i}" data-d="-1">▲</span><span data-a="mv" data-i="${i}" data-d="1">▼</span></div></div>`
      )
      .join('')}
    <button class="btn block" style="margin-top:14px" data-a="add-block">+ Add a time block</button>
    ${S.cfg.schedules.length > 1 ? '<button class="btn danger small" style="margin-top:22px" data-a="del-sched">Delete this schedule</button>' : ''}
  </div>`;
}

async function save(s, extra = {}) {
  const res = await api('/schedules', { method: 'POST', body: { id: s.id, name: s.name, defaultBoardId: s.defaultBoardId, rows: s.rows, ...extra } });
  apply(res);
  S.schedSel = res.schedule.id;
  window.dispatchEvent(new Event('nook-render'));
}

document.addEventListener('change', async (e) => {
  if (e.target.id === 'defBoard') {
    const s = sel();
    try {
      await save({ ...s, defaultBoardId: e.target.value });
    } catch (err) { toast(err.message, true); }
  }
  if (e.target.id === 'schedName') {
    const s = sel();
    try {
      await save({ ...s, name: e.target.value.trim() || s.name });
    } catch (err) { toast(err.message, true); }
  }
});

A['sel-sched'] = (t) => {
  S.schedSel = t.dataset.id;
  window.dispatchEvent(new Event('nook-render'));
};
A['new-sched'] = async () => {
  const s = sel();
  try {
    await save({ id: null, name: 'New schedule', defaultBoardId: s.defaultBoardId, rows: s.rows });
    toast('Copied. Rename it and edit the blocks.');
  } catch (e) { toast(e.message, true); }
};
A.activate = async () => {
  try {
    apply(await api(`/schedules/${encodeURIComponent(S.schedSel)}/activate`, { method: 'POST' }));
    window.dispatchEvent(new Event('nook-render'));
    toast(`“${sel().name}” is live`);
  } catch (e) { toast(e.message, true); }
};
let delArmed = 0;
A['del-sched'] = async (t) => {
  if (Date.now() - delArmed > 3000) {
    delArmed = Date.now();
    t.textContent = 'Tap again to delete';
    return;
  }
  try {
    apply(await api('/schedules/' + encodeURIComponent(S.schedSel), { method: 'DELETE' }));
    S.schedSel = S.cfg.activeScheduleId;
    window.dispatchEvent(new Event('nook-render'));
  } catch (e) { toast(e.message, true); }
};
A.mv = async (t, ev) => {
  ev.stopPropagation();
  const s = sel();
  const i = Number(t.dataset.i);
  const j = i + Number(t.dataset.d);
  if (j < 0 || j >= s.rows.length) return;
  const rows = [...s.rows];
  [rows[i], rows[j]] = [rows[j], rows[i]];
  try { await save({ ...s, rows }); } catch (e) { toast(e.message, true); }
};

/* ---------- block editor ---------- */
let B = null;
function blockSheet() {
  return `<h3>${B.i === null ? 'New time block' : 'Edit time block'}</h3>
    <label class="f">Show<select id="bBoard">${S.cfg.boards.map((b) => `<option value="${esc(b.id)}" ${b.id === B.row.boardId ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
    <div class="row"><label class="f" style="flex:1">From<input type="time" id="bStart" value="${B.row.start.padStart(5, '0')}"></label>
    <label class="f" style="flex:1">Until<input type="time" id="bEnd" value="${B.row.end === '23:59' ? '23:59' : B.row.end.padStart(5, '0')}"></label></div>
    <label class="f">Days</label>
    <div class="days">${ORDER.map((d) => `<button class="${B.row.days.includes(d) ? 'on' : ''}" data-a="bday" data-d="${d}">${LETTER[d]}</button>`).join('')}</div>
    <div class="seg"><button data-a="bpreset" data-p="all">Every day</button><button data-a="bpreset" data-p="wk">Weekdays</button><button data-a="bpreset" data-p="we">Weekends</button></div>
    <p class="muted" style="margin-top:12px">Ending earlier than the start runs past midnight (like 11 PM – 5 AM).</p>
    <div class="row" style="margin-top:14px"><button class="btn primary" style="flex:1" data-a="bsave">Save block</button>
    ${B.i === null ? '' : '<button class="btn danger" data-a="bdel">Delete</button>'}</div>`;
}
function readBlock() {
  B.row.boardId = document.getElementById('bBoard').value;
  B.row.start = document.getElementById('bStart').value || '00:00';
  B.row.end = document.getElementById('bEnd').value || '23:59';
}
function rerenderBlock() {
  readBlock();
  document.querySelector('.sheet').innerHTML = '<div class="grab"></div>' + blockSheet();
}
A['add-block'] = () => {
  B = { i: null, row: { id: '', boardId: S.cfg.boards[0].id, start: '09:00', end: '17:00', days: [1, 2, 3, 4, 5] } };
  openSheet(blockSheet());
};
A['edit-block'] = (t) => {
  const i = Number(t.dataset.i);
  const r = sel().rows[i];
  B = { i, row: { ...r, days: [...(r.days || ALL_DAYS)] } };
  openSheet(blockSheet());
};
A.bday = (t) => {
  const d = Number(t.dataset.d);
  B.row.days = B.row.days.includes(d) ? B.row.days.filter((x) => x !== d) : [...B.row.days, d];
  rerenderBlock();
};
A.bpreset = (t) => {
  B.row.days = { all: ALL_DAYS, wk: [1, 2, 3, 4, 5], we: [0, 6] }[t.dataset.p];
  rerenderBlock();
};
A.bsave = async () => {
  readBlock();
  if (!B.row.days.length) return toast('Pick at least one day', true);
  const s = sel();
  const rows = [...s.rows];
  if (B.i === null) rows.push(B.row);
  else rows[B.i] = B.row;
  try {
    await save({ ...s, rows });
    closeSheet();
  } catch (e) { toast(e.message, true); }
};
A.bdel = async () => {
  const s = sel();
  try {
    await save({ ...s, rows: s.rows.filter((_, i) => i !== B.i) });
    closeSheet();
  } catch (e) { toast(e.message, true); }
};
