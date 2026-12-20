import { api } from './api.js';
import { S, reload, loadData } from './state.js';
import { A, esc, toast, closeSheet } from './ui.js';
import { renderNow } from './now.js';
import { renderBoards, redrawAll } from './boards.js';
import { renderSchedule } from './schedule.js';
import { renderPhotos } from './photos.js';

const TABS = [['now', 'Now', renderNow], ['boards', 'Boards', renderBoards], ['schedule', 'Plan', renderSchedule], ['photos', 'Photos', renderPhotos]];
const app = document.getElementById('app');

// images that 404 (board not drawn yet) just hide
document.addEventListener('error', (e) => {
  if (e.target?.tagName === 'IMG' && e.target.hasAttribute('data-face')) e.target.style.visibility = 'hidden';
}, true);

function login(msg = '') {
  app.innerHTML = `<div class="login view">
    <div class="mini"><div><i style="width:70%"></i><i></i><i style="width:85%"></i><i style="width:55%"></i></div></div>
    <p class="kicker">Nook Boards</p><h1>Welcome back</h1>
    <input type="password" id="pin" autocomplete="current-password" placeholder="PIN" autofocus>
    <button class="btn primary block" id="go">Unlock</button><p class="err" id="err">${esc(msg)}</p></div>`;
  const submit = async () => {
    const btn = document.getElementById('go');
    btn.disabled = true;
    try {
      await api('/login', { method: 'POST', body: { pin: document.getElementById('pin').value } });
      boot();
    } catch (e) {
      btn.disabled = false;
      document.getElementById('err').textContent = e.message;
    }
  };
  document.getElementById('go').onclick = submit;
  document.getElementById('pin').onkeydown = (e) => e.key === 'Enter' && submit();
}

function shell() {
  app.innerHTML = `<main id="main"></main>
    <nav class="tabs"><div class="bar"><div class="pill" id="pill"></div>
    ${TABS.map(([id, label]) => `<button data-a="tab" data-id="${id}">${label}</button>`).join('')}</div></nav>`;
}

export function paint(animate = true) {
  const i = Math.max(0, TABS.findIndex((t) => t[0] === S.tab));
  const main = document.getElementById('main');
  if (!main) return;
  const y = window.scrollY;
  main.innerHTML = TABS[i][2]();
  if (!animate) main.firstElementChild.style.animation = 'none';
  document.getElementById('pill').style.transform = `translateX(${i * 100}%)`;
  document.querySelectorAll('.tabs button').forEach((b, k) => b.classList.toggle('on', k === i));
  if (!animate) window.scrollTo(0, y);
}

A.tab = (t) => {
  if (S.tab === t.dataset.id) return;
  S.tab = t.dataset.id;
  closeSheet();
  window.scrollTo(0, 0);
  paint();
};
window.addEventListener('nook-render', () => paint(false));
window.addEventListener('nook-locked', () => login('Please sign in again'));

async function boot() {
  try {
    await reload();
    await loadData();
  } catch {
    return login();
  }
  shell();
  paint();
  // first run / new boards: draw anything the Nook has never had
  if (S.cfg.boards.some((b) => !S.faces[b.id])) redrawAll(true);
}

api('/session').then((r) => (r.ok ? boot() : login())).catch(() => login());
if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister()));
