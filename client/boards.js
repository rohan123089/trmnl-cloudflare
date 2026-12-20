import { api, putFace } from './api.js';
import { S, apply, reload, loadData, boardById, tplById } from './state.js';
import { renderBoardPng } from './raster.js';
import { A, esc, toast, openSheet, setSheet, closeSheet, sheetEl } from './ui.js';
import { faceUrl } from './now.js';

let E = null; // board being edited { id, template, name, fields }
let previewTimer = 0;
let previewUrl = '';

export function renderBoards() {
  const tpl = (id) => S.templates.find((t) => t.id === id)?.label || id;
  return `<div class="view">
    <div class="top"><div><p class="kicker">Your screens</p><h1>Boards</h1></div></div>
    <p class="muted" style="margin:0 0 16px">A board is one full screen for the Nook. Make as many as you like, then arrange them on the schedule.</p>
    <div class="grid">
      ${S.cfg.boards
        .map(
          (b) => `<button class="bcard" data-a="edit" data-id="${esc(b.id)}">
            <img class="th" data-face alt="" src="${faceUrl(b.id)}"><b>${esc(b.name)}</b>${b.name.toLowerCase() === tpl(b.template).toLowerCase() ? '' : `<i>${esc(tpl(b.template))}</i>`}</button>`
        )
        .join('')}
      <button class="bcard new" data-a="new"><div><span>+</span>New board</div></button>
    </div>
  </div>`;
}

/* ---------- editor sheet ---------- */

function fieldHtml(f) {
  const v = E.fields[f.key] ?? '';
  const label = `<label class="f">${esc(f.label)}`;
  if (f.type === 'textarea')
    return `${label}<textarea data-f="${f.key}" placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea></label>`;
  if (f.type === 'album') {
    if (!S.cfg.albums.length)
      return `${label}<p class="muted" style="text-transform:none;letter-spacing:0;margin:6px 0 0">Make an album in the Photos tab first.</p></label>`;
    return `${label}<select data-f="${f.key}"><option value="">Choose an album</option>${S.cfg.albums
      .map((a) => `<option value="${esc(a.id)}" ${a.id === v ? 'selected' : ''}>${esc(a.name)} (${a.images.length})</option>`)
      .join('')}</select></label>`;
  }
  return `${label}<input type="${f.type === 'date' ? 'date' : 'text'}" data-f="${f.key}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}"></label>`;
}

function editorHtml() {
  const t = tplById(E.template);
  return `<h3>${E.id ? 'Edit board' : 'New ' + esc(t.label.toLowerCase())}</h3>
    <label class="f">Name<input type="text" data-f="__name" value="${esc(E.name)}" placeholder="${esc(t.label)}"></label>
    ${t.fields.map(fieldHtml).join('')}
    <div class="preview"><div class="eink"><img id="prev" alt=""><div class="empty-face" id="prevMsg"><span class="spin"></span>Drawing preview…</div></div></div>
    <div class="row" style="margin-top:16px">
      <button class="btn primary" style="flex:1" data-a="save-board" id="saveBoard">Save board</button>
      ${E.id ? '<button class="btn danger" data-a="del-board" id="delBoard">Delete</button>' : ''}
    </div>`;
}

function queuePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(async () => {
    const img = document.getElementById('prev');
    if (!img) return;
    try {
      const png = await renderBoardPng({ id: E.id || 'preview', template: E.template, name: E.name, fields: E.fields });
      if (!document.getElementById('prev')) return;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(new Blob([png], { type: 'image/png' }));
      img.src = previewUrl;
      document.getElementById('prevMsg')?.remove();
    } catch (e) {
      const m = document.getElementById('prevMsg');
      if (m) m.textContent = e.message;
    }
  }, 280);
}

document.addEventListener('input', (e) => {
  const key = e.target?.dataset?.f;
  if (!key || !E) return;
  if (key === '__name') E.name = e.target.value;
  else E.fields[key] = e.target.value;
  queuePreview();
});
document.addEventListener('change', (e) => {
  const key = e.target?.dataset?.f;
  if (key && E && key !== '__name') {
    E.fields[key] = e.target.value;
    queuePreview();
  }
});

A.new = () => {
  openSheet(`<h3>New board</h3><p class="muted">What should it show?</p>
    <div class="tpl-grid">${S.templates
      .map((t) => `<button class="tpl" data-a="pick-tpl" data-t="${t.id}"><b>${esc(t.label)}</b><span>${esc(t.blurb)}</span></button>`)
      .join('')}</div>`);
};

A['pick-tpl'] = (t) => {
  const tpl = tplById(t.dataset.t);
  E = { id: null, template: tpl.id, name: '', fields: {} };
  if (tpl.id === 'countdown') E.fields.date = '';
  setSheet(editorHtml());
  queuePreview();
};

A.edit = (t) => {
  const b = boardById(t.dataset.id);
  E = { id: b.id, template: b.template, name: b.name, fields: { ...b.fields } };
  openSheet(editorHtml());
  queuePreview();
};

async function drawAndStore(board) {
  const png = await renderBoardPng(board);
  await putFace(board.id, png);
}

A['save-board'] = async (btn) => {
  const t = tplById(E.template);
  for (const f of t.fields) {
    if (f.required && !String(E.fields[f.key] || '').trim()) return toast(`Fill in “${f.label}”`, true);
  }
  btn.disabled = true;
  btn.innerHTML = '<span class="spin"></span>Saving…';
  try {
    const res = await api('/boards', {
      method: 'POST',
      body: { id: E.id, template: E.template, name: E.name.trim() || t.label, fields: E.fields },
    });
    apply(res);
    await drawAndStore(res.board);
    await reload();
    closeSheet();
    window.dispatchEvent(new Event('nook-render'));
    toast('Saved and drawn for the Nook');
  } catch (e) {
    btn.disabled = false;
    btn.textContent = 'Save board';
    toast(e.message, true);
  }
};

let delArmed = 0;
A['del-board'] = async (btn) => {
  if (Date.now() - delArmed > 3000) {
    delArmed = Date.now();
    btn.textContent = 'Tap again to delete';
    return;
  }
  try {
    apply(await api('/boards/' + encodeURIComponent(E.id), { method: 'DELETE' }));
    closeSheet();
    window.dispatchEvent(new Event('nook-render'));
    toast('Board deleted');
  } catch (e) {
    toast(e.message, true);
  }
};

/* ---------- drawing everything ---------- */

export async function redrawAll(onlyMissing = false) {
  await loadData();
  let n = 0;
  for (const b of S.cfg.boards) {
    if (onlyMissing && S.faces[b.id]) continue;
    if (b.template === 'photos' && !b.fields?.albumId) continue;
    try {
      await drawAndStore(b);
      n++;
    } catch (e) {
      if (!onlyMissing) toast(`${b.name}: ${e.message}`, true);
    }
  }
  await reload();
  window.dispatchEvent(new Event('nook-render'));
  if (!onlyMissing) toast(n ? `Redrew ${n} board${n === 1 ? '' : 's'}` : 'Nothing to redraw');
}
