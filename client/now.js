import { api } from './api.js';
import { S, apply, boardById } from './state.js';
import { A, esc, toast, openSheet, closeSheet, ago, span, clockAt, ICONS } from './ui.js';
import { openSettings } from './settings.js';
import { redrawAll } from './boards.js';

export const faceUrl = (id) => `/admin/api/faces/${encodeURIComponent(id)}?v=${S.faces[id] || 0}`;

export function renderNow() {
  const { cfg, status } = S;
  const board = boardById(status.activeBoardId) || cfg.boards[0];
  const sched = cfg.schedules.find((s) => s.id === cfg.activeScheduleId);
  const seen = status.lastSeen;
  const waitMs = cfg.refreshMinutes * 60e3;
  let seenHtml = `<span class="dot warn"></span>The Nook hasn’t checked in yet`;
  if (seen) {
    const age = status.now - seen.at;
    const ok = age < waitMs * 2.5;
    seenHtml = `<span class="dot ${ok ? 'ok' : 'warn'}"></span>Nook checked in ${ago(age)}${ok ? '' : ' — it may be asleep or offline'}`;
  }
  const pinned = status.source === 'pinned';
  const until = cfg.override?.until;
  const next = status.next;
  const nextB = next && boardById(next.boardId);
  return `<div class="view">
    <div class="top">
      <div><p class="kicker">Nook Simple Touch</p><h1>On the screen</h1></div>
      <button class="iconbtn" data-a="settings" aria-label="Settings">${ICONS.gear}</button>
    </div>
    <figure class="device"><div class="bezel"><div class="eink" id="eink">
      <div class="empty-face">Not drawn yet.<br>Tap “Redraw all”.</div>
      <img data-face alt="" src="${faceUrl(board.id)}"><div class="flash"></div>
    </div></div></figure>
    <p class="caption">Showing <b>${esc(board.name)}</b></p>
    <p class="stat">${pinned ? `Pinned by you${until ? ' until ' + clockAt(Date.parse(until)) : ''}` : `From the “${esc(sched?.name || '')}” schedule`}${!pinned && nextB ? ` · ${esc(nextB.name)} at ${clockAt(status.now + next.minutes * 60e3)} (in ${span(next.minutes)})` : ''}</p>
    <p class="stat">${seenHtml}</p>
    ${pinned ? `<div class="pin-banner"><span>Pinned: stays on ${esc(board.name)}</span><button data-a="unpin">Back to schedule</button></div>` : ''}
    <h2>Show on the Nook</h2>
    <div class="scroller">${cfg.boards
      .map(
        (b) => `<button class="chip-board ${b.id === board.id ? 'on' : ''}" data-a="pick" data-id="${esc(b.id)}">
          <img class="th" data-face alt="" src="${faceUrl(b.id)}"><b>${esc(b.name)}</b><i>${esc(S.templates.find((t) => t.id === b.template)?.label || b.template)}</i></button>`
      )
      .join('')}</div>
    <p class="muted">The Nook picks up changes the next time it wakes (every ${cfg.refreshMinutes >= 60 ? cfg.refreshMinutes / 60 + ' h' : cfg.refreshMinutes + ' min'}).</p>
    <button class="btn block" style="margin-top:18px" data-a="redraw">Redraw all boards</button>
  </div>`;
}

export function flashDevice() {
  const el = document.getElementById('eink');
  if (!el) return;
  el.classList.remove('flashing');
  void el.offsetWidth;
  el.classList.add('flashing');
}

A.settings = () => openSettings();
A.redraw = async (t) => {
  t.disabled = true;
  t.innerHTML = '<span class="spin"></span>Drawing…';
  await redrawAll();
};

A.pick = (t) => {
  const b = boardById(t.dataset.id);
  openSheet(`<h3>Show “${esc(b.name)}”</h3><p class="muted">Pin this board on the Nook for a while.</p>
    ${[
      ['1h', 'For 1 hour', 'Then it goes back to the schedule'],
      ['4h', 'For 4 hours', 'Good for a study block'],
      ['change', 'Until the schedule changes', 'Stays until the next time block'],
      ['forever', 'Until I unpin it', 'Ignores the schedule'],
    ]
      .map(([k, l, s]) => `<button class="opt" data-a="pin" data-id="${esc(b.id)}" data-until="${k}"><span>${l}<br><small>${s}</small></span><span>→</span></button>`)
      .join('')}`);
};

A.pin = async (t) => {
  try {
    apply(await api('/override', { method: 'POST', body: { boardId: t.dataset.id, until: t.dataset.until } }));
    closeSheet();
    window.dispatchEvent(new Event('nook-render'));
    flashDevice();
    toast('Pinned. The Nook updates at its next check.');
  } catch (e) {
    toast(e.message, true);
  }
};

A.unpin = async () => {
  try {
    apply(await api('/override', { method: 'DELETE' }));
    window.dispatchEvent(new Event('nook-render'));
    flashDevice();
    toast('Back on the schedule.');
  } catch (e) {
    toast(e.message, true);
  }
};
