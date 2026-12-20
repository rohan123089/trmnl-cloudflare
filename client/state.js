import { api } from './api.js';

export const S = {
  cfg: null,
  templates: [],
  faces: {},
  status: null,
  data: null,
  tab: 'now',
  schedSel: null,
};

export function apply(payload) {
  if (!payload?.config) return;
  S.cfg = payload.config;
  S.templates = payload.templates || S.templates;
  S.faces = payload.faces || S.faces;
  S.status = payload.status || S.status;
  if (!S.cfg.schedules.some((s) => s.id === S.schedSel)) S.schedSel = S.cfg.activeScheduleId;
}

export async function reload() {
  apply(await api('/config'));
  return S;
}

export async function loadData() {
  try {
    S.data = await api('/data');
  } catch {
    S.data = { events: [], weather: null };
  }
}

export const boardById = (id) => S.cfg?.boards.find((b) => b.id === id);
export const boardIndex = (id) => Math.max(0, S.cfg.boards.findIndex((b) => b.id === id));
export const tplById = (id) => S.templates.find((t) => t.id === id);
