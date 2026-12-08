const TEMPLATES = [
  { id: 'agenda', label: 'Agenda', description: "Today's events + weather", fields: [] },
  { id: 'month', label: 'Month', description: 'Month calendar + weather', fields: [] },
  {
    id: 'photos',
    label: 'Photos',
    description: 'Image from an album',
    fields: [{ key: 'albumId', label: 'Album', type: 'album', required: true }],
  },
  {
    id: 'text',
    label: 'Text',
    description: 'Title + body',
    fields: [
      { key: 'title', label: 'Title', type: 'text', required: true },
      { key: 'body', label: 'Body', type: 'textarea', required: false },
    ],
  },
];

let config = null;
let status = null;

const $ = (sel) => document.querySelector(sel);
const loginEl = $('#login');
const shellEl = $('#shell');
const msgEl = $('#msg');

function showMsg(text, ok = true) {
  msgEl.textContent = text;
  msgEl.className = ok ? 'ok' : 'err';
  msgEl.classList.remove('hidden');
  setTimeout(() => msgEl.classList.add('hidden'), 3500);
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    credentials: 'same-origin',
    headers: opts.body && !(opts.body instanceof FormData)
      ? { 'Content-Type': 'application/json', ...(opts.headers || {}) }
      : opts.headers,
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || res.statusText || 'Request failed');
  return data;
}

async function refresh() {
  const data = await api('/admin/api/config');
  config = data.config;
  status = data.status;
  renderAll();
}

function boardName(id) {
  return config.boards.find((b) => b.id === id)?.name || id || '—';
}

function renderAll() {
  $('#nowFace').textContent = `Showing: ${boardName(status?.activeBoardId)} (${status?.source || '?'})`;
  renderNow();
  renderBoards();
  renderAlbums();
  renderSchedule();
}

function renderNow() {
  const el = $('#tab-now');
  const opts = config.boards
    .map((b) => `<option value="${b.id}" ${b.id === status?.activeBoardId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
    .join('');
  el.innerHTML = `
    <div class="card">
      <h2>Show now</h2>
      <p class="muted">Temporary override until you clear it (or it expires).</p>
      <label>Board</label>
      <select id="overrideBoard">${opts}</select>
      <label>Expires</label>
      <select id="overrideUntil">
        <option value="">Until I clear it</option>
        <option value="1">In 1 hour</option>
        <option value="4">In 4 hours</option>
        <option value="boundary">Next schedule boundary</option>
      </select>
      <button class="btn primary block" id="setOverride">Show this board</button>
      <button class="btn block" id="clearOverride" ${config.override ? '' : 'disabled'}>Clear override</button>
      ${config.override ? `<p class="muted">Override: ${escapeHtml(boardName(config.override.boardId))}${config.override.until ? ` until ${escapeHtml(config.override.until)}` : ''}</p>` : ''}
    </div>
    <div class="card">
      <h2>Preview</h2>
      <img alt="current face" style="width:100%;border-radius:10px;border:1px solid var(--line);background:#ddd"
        src="/image/${encodeURIComponent(status?.activeBoardId || '')}?t=${Date.now()}" />
    </div>
  `;
  $('#setOverride').onclick = async () => {
    try {
      await api('/admin/api/override', {
        method: 'POST',
        body: JSON.stringify({
          boardId: $('#overrideBoard').value,
          untilMode: $('#overrideUntil').value || null,
        }),
      });
      showMsg('Override set');
      await refresh();
    } catch (e) {
      showMsg(e.message, false);
    }
  };
  $('#clearOverride').onclick = async () => {
    try {
      await api('/admin/api/override', { method: 'DELETE' });
      showMsg('Override cleared');
      await refresh();
    } catch (e) {
      showMsg(e.message, false);
    }
  };
}

function renderBoards() {
  const el = $('#tab-boards');
  const cards = config.boards
    .map(
      (b) => `
      <div class="card">
        <div class="row">
          <div>
            <strong>${escapeHtml(b.name)}</strong>
            <div><span class="pill">${escapeHtml(b.template)}</span></div>
          </div>
          <div class="stack">
            <button class="btn" data-edit="${b.id}">Edit</button>
            <button class="btn danger" data-del="${b.id}">Delete</button>
          </div>
        </div>
      </div>`
    )
    .join('');

  el.innerHTML = `
    <button class="btn primary block" id="addBoard">Add board</button>
    ${cards || '<p class="muted">No boards yet</p>'}
    <div id="boardForm" class="card hidden"></div>
  `;

  $('#addBoard').onclick = () => openBoardForm(null);
  el.querySelectorAll('[data-edit]').forEach((btn) => {
    btn.onclick = () => openBoardForm(config.boards.find((b) => b.id === btn.dataset.edit));
  });
  el.querySelectorAll('[data-del]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Delete this board?')) return;
      try {
        await api('/admin/api/boards/' + encodeURIComponent(btn.dataset.del), { method: 'DELETE' });
        showMsg('Board deleted');
        await refresh();
      } catch (e) {
        showMsg(e.message, false);
      }
    };
  });
}

function openBoardForm(board) {
  const form = $('#boardForm');
  form.classList.remove('hidden');
  const t = board?.template || 'agenda';
  const tpl = TEMPLATES.find((x) => x.id === t) || TEMPLATES[0];
  form.innerHTML = `
    <h2>${board ? 'Edit board' : 'Add board'}</h2>
    <label>Name</label>
    <input id="bName" value="${escapeAttr(board?.name || '')}" />
    <label>Template</label>
    <select id="bTemplate">
      ${TEMPLATES.map((x) => `<option value="${x.id}" ${x.id === t ? 'selected' : ''}>${x.label}</option>`).join('')}
    </select>
    <p class="muted" id="bDesc">${escapeHtml(tpl.description)}</p>
    <div id="bFields"></div>
    <button class="btn primary block" id="saveBoard">Save</button>
    <button class="btn block" id="cancelBoard">Cancel</button>
  `;
  const paintFields = () => {
    const cur = TEMPLATES.find((x) => x.id === $('#bTemplate').value);
    $('#bDesc').textContent = cur.description;
    $('#bFields').innerHTML = cur.fields
      .map((f) => {
        const val = board?.fields?.[f.key] || '';
        if (f.type === 'album') {
          const opts = config.albums
            .map((a) => `<option value="${a.id}" ${a.id === val ? 'selected' : ''}>${escapeHtml(a.name)}</option>`)
            .join('');
          return `<label>${escapeHtml(f.label)}</label><select id="field-${f.key}"><option value="">Select…</option>${opts}</select>`;
        }
        if (f.type === 'textarea') {
          return `<label>${escapeHtml(f.label)}</label><textarea id="field-${f.key}">${escapeHtml(val)}</textarea>`;
        }
        return `<label>${escapeHtml(f.label)}</label><input id="field-${f.key}" value="${escapeAttr(val)}" />`;
      })
      .join('');
  };
  paintFields();
  $('#bTemplate').onchange = paintFields;
  $('#cancelBoard').onclick = () => form.classList.add('hidden');
  $('#saveBoard').onclick = async () => {
    const template = $('#bTemplate').value;
    const meta = TEMPLATES.find((x) => x.id === template);
    const fields = {};
    for (const f of meta.fields) {
      fields[f.key] = $(`#field-${f.key}`)?.value || '';
      if (f.required && !fields[f.key]) {
        showMsg(`${f.label} is required`, false);
        return;
      }
    }
    try {
      await api('/admin/api/boards', {
        method: 'POST',
        body: JSON.stringify({
          id: board?.id || null,
          name: $('#bName').value.trim() || 'Board',
          template,
          fields,
        }),
      });
      showMsg('Board saved');
      await refresh();
    } catch (e) {
      showMsg(e.message, false);
    }
  };
}

function renderAlbums() {
  const el = $('#tab-albums');
  const cards = config.albums
    .map(
      (a) => `
      <div class="card">
        <div class="row">
          <div>
            <strong>${escapeHtml(a.name)}</strong>
            <div class="muted">${(a.images || []).length} images</div>
          </div>
          <button class="btn danger" data-adel="${a.id}">Delete</button>
        </div>
        <div class="thumbs" style="margin-top:10px">
          ${(a.images || [])
            .map(
              (img) => `
            <div>
              <img class="thumb" src="/album-image/${encodeURIComponent(a.id)}/${encodeURIComponent(img)}?t=${Date.now()}" alt="" />
              <button class="btn danger" style="padding:4px 8px;font-size:0.75rem;margin-top:4px" data-idel="${a.id}" data-img="${escapeAttr(img)}">Remove</button>
            </div>`
            )
            .join('')}
        </div>
        <label style="margin-top:10px">Upload images</label>
        <input type="file" accept="image/*" multiple data-up="${a.id}" />
      </div>`
    )
    .join('');

  el.innerHTML = `
    <div class="card">
      <h2>New album</h2>
      <label>Name</label>
      <input id="albumName" placeholder="Family, School, …" />
      <button class="btn primary block" id="createAlbum">Create album</button>
    </div>
    ${cards || '<p class="muted">No albums yet</p>'}
  `;

  $('#createAlbum').onclick = async () => {
    try {
      await api('/admin/api/albums', {
        method: 'POST',
        body: JSON.stringify({ name: $('#albumName').value.trim() || 'Album' }),
      });
      showMsg('Album created');
      await refresh();
    } catch (e) {
      showMsg(e.message, false);
    }
  };
  el.querySelectorAll('[data-adel]').forEach((btn) => {
    btn.onclick = async () => {
      if (!confirm('Delete album and its images?')) return;
      try {
        await api('/admin/api/albums/' + encodeURIComponent(btn.dataset.adel), { method: 'DELETE' });
        showMsg('Album deleted');
        await refresh();
      } catch (e) {
        showMsg(e.message, false);
      }
    };
  });
  el.querySelectorAll('[data-idel]').forEach((btn) => {
    btn.onclick = async () => {
      try {
        await api(
          `/admin/api/albums/${encodeURIComponent(btn.dataset.idel)}/images/${encodeURIComponent(btn.dataset.img)}`,
          { method: 'DELETE' }
        );
        showMsg('Image removed');
        await refresh();
      } catch (e) {
        showMsg(e.message, false);
      }
    };
  });
  el.querySelectorAll('[data-up]').forEach((input) => {
    input.onchange = async () => {
      const files = [...input.files];
      if (!files.length) return;
      const fd = new FormData();
      for (const f of files) fd.append('files', f);
      try {
        const res = await fetch(`/admin/api/albums/${encodeURIComponent(input.dataset.up)}/upload`, {
          method: 'POST',
          body: fd,
          credentials: 'same-origin',
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Upload failed');
        showMsg(`Uploaded ${files.length}`);
        await refresh();
      } catch (e) {
        showMsg(e.message, false);
      }
    };
  });
}

function renderSchedule() {
  const el = $('#tab-schedule');
  const rows = (config.schedule || [])
    .map(
      (s, i) => `
      <div class="card">
        <label>Board</label>
        <select data-sboard="${i}">
          ${config.boards
            .map((b) => `<option value="${b.id}" ${b.id === s.boardId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
            .join('')}
        </select>
        <div class="row" style="margin-top:8px">
          <div style="flex:1">
            <label>Start</label>
            <input type="time" data-sstart="${i}" value="${escapeAttr(s.start)}" />
          </div>
          <div style="flex:1">
            <label>End</label>
            <input type="time" data-send="${i}" value="${escapeAttr(s.end === '23:59' ? '23:59' : s.end)}" />
          </div>
        </div>
        <button class="btn danger block" data-sdel="${i}">Remove window</button>
      </div>`
    )
    .join('');

  el.innerHTML = `
    <div class="card">
      <h2>Default board</h2>
      <p class="muted">Used when no schedule window matches.</p>
      <select id="defaultBoard">
        ${config.boards
          .map((b) => `<option value="${b.id}" ${b.id === config.defaultBoardId ? 'selected' : ''}>${escapeHtml(b.name)}</option>`)
          .join('')}
      </select>
    </div>
    ${rows || '<p class="muted">No windows — default board always shows.</p>'}
    <button class="btn block" id="addWindow">Add window</button>
    <button class="btn primary block" id="saveSchedule">Save schedule</button>
  `;

  $('#addWindow').onclick = () => {
    config.schedule = config.schedule || [];
    config.schedule.push({
      id: 'sched-' + Math.random().toString(36).slice(2, 8),
      boardId: config.defaultBoardId || config.boards[0]?.id,
      start: '09:00',
      end: '17:00',
    });
    renderSchedule();
  };
  el.querySelectorAll('[data-sdel]').forEach((btn) => {
    btn.onclick = () => {
      config.schedule.splice(Number(btn.dataset.sdel), 1);
      renderSchedule();
    };
  });
  $('#saveSchedule').onclick = async () => {
    const schedule = (config.schedule || []).map((s, i) => ({
      id: s.id || 'sched-' + i,
      boardId: el.querySelector(`[data-sboard="${i}"]`).value,
      start: el.querySelector(`[data-sstart="${i}"]`).value || '00:00',
      end: el.querySelector(`[data-send="${i}"]`).value || '23:59',
    }));
    try {
      await api('/admin/api/schedule', {
        method: 'POST',
        body: JSON.stringify({
          defaultBoardId: $('#defaultBoard').value,
          schedule,
        }),
      });
      showMsg('Schedule saved');
      await refresh();
    } catch (e) {
      showMsg(e.message, false);
    }
  };
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function escapeAttr(s) {
  return escapeHtml(s).replace(/'/g, '&#39;');
}

document.querySelectorAll('nav button').forEach((btn) => {
  btn.onclick = () => {
    document.querySelectorAll('nav button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    ['now', 'boards', 'albums', 'schedule'].forEach((t) => {
      $(`#tab-${t}`).classList.toggle('hidden', t !== btn.dataset.tab);
    });
  };
});

$('#loginBtn').onclick = async () => {
  $('#loginErr').classList.add('hidden');
  try {
    await api('/admin/api/login', {
      method: 'POST',
      body: JSON.stringify({ pin: $('#pin').value }),
    });
    loginEl.classList.add('hidden');
    shellEl.classList.remove('hidden');
    await refresh();
  } catch (e) {
    $('#loginErr').textContent = e.message;
    $('#loginErr').classList.remove('hidden');
  }
};

api('/admin/api/session')
  .then(async (s) => {
    if (s.ok) {
      loginEl.classList.add('hidden');
      shellEl.classList.remove('hidden');
      await refresh();
    }
  })
  .catch(() => {});
