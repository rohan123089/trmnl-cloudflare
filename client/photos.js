import { api } from './api.js';
import { S, apply } from './state.js';
import { A, esc, toast, openSheet, closeSheet } from './ui.js';
import { redrawAll } from './boards.js';

const imgUrl = (a, f) => `/admin/api/album-image/${encodeURIComponent(a.id)}/${encodeURIComponent(f)}`;

export function renderPhotos() {
  return `<div class="view">
    <div class="top"><div><p class="kicker">For photo boards</p><h1>Photos</h1></div></div>
    <p class="muted" style="margin:0 0 14px">Albums feed Photo boards. Pictures are turned black-and-white and sharpened for e-ink, and a new one shows up each hour.</p>
    <div class="row"><input type="text" id="newAlbum" placeholder="New album name" style="margin:0"><button class="btn primary" data-a="mk-album">Add</button></div>
    ${S.cfg.albums
      .map(
        (a) => `<div class="album"><div class="row between"><h3>${esc(a.name)}</h3><span class="muted">${a.images.length} photo${a.images.length === 1 ? '' : 's'}</span></div>
        <div class="thumbs">${a.images.map((f) => `<button data-a="view-photo" data-a-id="${esc(a.id)}" data-f="${esc(f)}"><img loading="lazy" alt="" src="${imgUrl(a, f)}"></button>`).join('')}</div>
        <div class="row" style="margin-top:14px">
          <label class="btn small primary" style="cursor:pointer">+ Add photos<input type="file" accept="image/*" multiple hidden data-up="${esc(a.id)}"></label>
          <button class="btn small danger" data-a="del-album" data-id="${esc(a.id)}">Delete album</button></div></div>`
      )
      .join('')}
    ${S.cfg.albums.length ? '' : '<p class="muted" style="margin-top:22px">No albums yet.</p>'}
  </div>`;
}

async function shrink(file, max = 1200) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
}

document.addEventListener('change', async (e) => {
  const id = e.target?.dataset?.up;
  if (!id || !e.target.files?.length) return;
  const files = [...e.target.files];
  e.target.value = '';
  toast(`Preparing ${files.length} photo${files.length === 1 ? '' : 's'}…`);
  try {
    const form = new FormData();
    for (const f of files) form.append('files', await shrink(f), 'photo.jpg');
    apply(await api(`/albums/${encodeURIComponent(id)}/upload`, { method: 'POST', form }));
    window.dispatchEvent(new Event('nook-render'));
    toast('Uploaded. Redrawing photo boards…');
    await redrawAll(false);
  } catch (err) {
    toast(err.message, true);
  }
});

A['mk-album'] = async () => {
  const el = document.getElementById('newAlbum');
  const name = el.value.trim();
  if (!name) return toast('Name the album first', true);
  try {
    apply(await api('/albums', { method: 'POST', body: { name } }));
    window.dispatchEvent(new Event('nook-render'));
  } catch (e) { toast(e.message, true); }
};

let armed = 0;
A['del-album'] = async (t) => {
  if (Date.now() - armed > 3000) {
    armed = Date.now();
    t.textContent = 'Tap again to delete';
    return;
  }
  try {
    apply(await api('/albums/' + encodeURIComponent(t.dataset.id), { method: 'DELETE' }));
    window.dispatchEvent(new Event('nook-render'));
  } catch (e) { toast(e.message, true); }
};

A['view-photo'] = (t) => {
  const a = S.cfg.albums.find((x) => x.id === t.dataset.aId);
  openSheet(`<img alt="" style="width:100%;border-radius:12px" src="${imgUrl(a, t.dataset.f)}">
    <button class="btn danger block" style="margin-top:14px" data-a="rm-photo" data-a-id="${esc(a.id)}" data-f="${esc(t.dataset.f)}">Remove this photo</button>`);
};
A['rm-photo'] = async (t) => {
  try {
    apply(await api(`/albums/${encodeURIComponent(t.dataset.aId)}/images/${encodeURIComponent(t.dataset.f)}`, { method: 'DELETE' }));
    closeSheet();
    window.dispatchEvent(new Event('nook-render'));
  } catch (e) { toast(e.message, true); }
};
