import { api } from './api.js';
import { S, apply } from './state.js';
import { A, esc, toast, openSheet, closeSheet } from './ui.js';
import { redrawAll } from './boards.js';

const CHOICES = [[5, '5 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours']];

function sheetHtml() {
  const api = location.origin + '/api';
  return `<h3>Settings</h3>
    <label class="f">How often the Nook checks for changes</label>
    <div class="seg">${CHOICES.map(([m, l]) => `<button class="${S.cfg.refreshMinutes === m ? 'on' : ''}" data-a="refresh" data-m="${m}">${l}</button>`).join('')}</div>
    <p class="muted" style="margin-top:8px">Faster checks feel more direct but use more battery.</p>
    <label class="f">Nook server address</label>
    <p style="font-family:var(--mono);font-size:13px;word-break:break-all;margin:6px 0 0">${esc(api)}</p>
    <label class="f">Change the PIN</label>
    <p class="muted" style="margin:6px 0 0;text-transform:none;letter-spacing:0">On your computer run <code>npx wrangler secret put ADMIN_PIN</code>, then update the same PIN in GitHub → Settings → Secrets.</p>
    <button class="btn block" style="margin-top:20px" data-a="sign-out">Sign out</button>`;
}

export function openSettings() {
  openSheet(sheetHtml());
}

A.refresh = async (t) => {
  try {
    apply(await api('/settings', { method: 'POST', body: { refreshMinutes: Number(t.dataset.m) } }));
    document.querySelector('.sheet').innerHTML = '<div class="grab"></div>' + sheetHtml();
    window.dispatchEvent(new Event('nook-render'));
    toast('Saved');
  } catch (e) { toast(e.message, true); }
};
A['sign-out'] = async () => {
  await api('/logout', { method: 'POST' }).catch(() => {});
  location.reload();
};
