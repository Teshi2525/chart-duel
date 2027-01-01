import { S } from './state.js';
import { api } from './net.js';
import { LIB, makeInd } from './indicators.js';

/** Chart settings: one flat object, so every screen that shows a chart looks the same. Colours are #rrggbb or #rrggbbaa. */
const FIB = [[0, '#787b86'], [0.236, '#f23645'], [0.382, '#ff9800'], [0.5, '#4caf50'], [0.618, '#089981'], [0.786, '#00bcd4'], [1, '#787b86'], [1.272, '#81c784', false], [1.618, '#2962ff'], [2.618, '#f23645', false], [3.618, '#9c27b0', false], [4.236, '#e91e63', false]]
  .map(([v, color, on = true]) => ({ v, color, on }));

const DARK = {
  interval: 5, type: 'candles',
  bodyOn: true, up: '#089981', down: '#f23645', borderOn: true, borderUp: '#089981', borderDown: '#f23645', wickOn: true, wickUp: '#089981', wickDown: '#f23645',
  line: '#2962ff', lineWidth: 2, fill: '#2962ff47', baseUp: '#089981', baseDown: '#f23645',
  lastOn: true, lastColor: '', lastStyle: 1, countdown: true,
  nameOn: true, ohlcOn: true, indOn: true, markOn: false, mark: '#787b8633', markSize: 64,
  scale: 0, invert: false, side: 'right', scaleText: '#b2b5be', fontSize: 12, scaleLine: '#2a2e39', marginTop: 10, marginBottom: 8, rightGap: 10,
  bgType: 'solid', bg: '#131722', bg2: '#1e222d',
  vOn: true, v: '#2a2e3999', vStyle: 0, hOn: true, hh: '#2a2e3999', hStyle: 0,
  crossMagnet: false, cross: '#9598a1', crossWidth: 1, crossStyle: 2, crossLabel: '#363a45',
  posOn: true, posColor: '#2962ff', posStyle: 2, fillsOn: true, buy: '#2962ff', sell: '#f23645', fillSize: 7,
  toolColor: '#2962ff', toolWidth: 2, toolStyle: 0, toolFill: 20, toolText: 14, fib: FIB, fibFill: 10,
  inds: [], favs: [],
};
export const DEFAULTS = DARK;
const candles = (up, down, bUp = up, bDown = down) => ({ up, down, borderUp: bUp, borderDown: bDown, wickUp: bUp, wickDown: bDown, baseUp: up, baseDown: down });
const grid = (c) => ({ v: c, hh: c });

export const BUILT_IN = [
  ['TradingView Dark', {}],
  ['TradingView Black', { bg: '#0f0f0f', bg2: '#1c1c1c', ...grid('#f2f2f20f'), scaleText: '#dbdbdb', scaleLine: '#2e2e2e', crossLabel: '#3d3d3d' }],
  ['TradingView Light', { bg: '#ffffff', bg2: '#f0f3fa', ...grid('#2a2e390f'), scaleText: '#131722', scaleLine: '#e0e3eb', crossLabel: '#131722', mark: '#78788626' }],
  ['TickDuel', { bg: '#161226', bg2: '#211b38', ...grid('#2a2344'), scaleText: '#a59dc4', scaleLine: '#332b52', crossLabel: '#332b52', ...candles('#2ee6a6', '#ff5c77'), line: '#a67bff', fill: '#a67bff40', posColor: '#dcff3c', buy: '#dcff3c', sell: '#ff5c77', toolColor: '#dcff3c' }],
  ['Black and white', { bg: '#000000', bg2: '#111111', ...grid('#ffffff12'), scaleText: '#d1d4dc', scaleLine: '#2a2a2a', ...candles('#ffffff', '#000000', '#ffffff', '#ffffff'), line: '#ffffff', fill: '#ffffff26' }],
  ['Blue and white', { bg: '#0c0e15', bg2: '#161a25', vOn: false, hOn: false, scaleText: '#b2b5be', ...candles('#2962ff', '#ffffff') }],
  ['Clean paper', { bg: '#f7f5ef', bg2: '#ece8dd', vOn: false, hOn: false, scaleText: '#3a3a3a', scaleLine: '#d9d4c7', crossLabel: '#3a3a3a', ...candles('#3d8f78', '#26272b'), posColor: '#1e53e5', mark: '#3a3a3a1a' }],
];

const MOST = 25;
/** Indicators saved before there was a library: one on/off switch each. */
const OLD = [['sma1', 'sma'], ['sma2', 'sma'], ['ema1', 'ema'], ['ema2', 'ema'], ['bb', 'bb'], ['rsi', 'rsi'], ['macd', 'macd']];
const upgrade = (raw) => OLD.filter(([k]) => raw[k] === true).map(([k, type]) => ({
  type, hide: raw[`${k}Hide`], in: { len: raw[`${k}Len`], mult: raw.bbMult, src: raw[`${k}Src`], fast: raw.macdFast, slow: raw.macdSlow, sig: raw.macdSignal },
  st: type === 'bb' ? { mid: { color: raw.bbMid, width: raw.bbWidth }, up: { color: raw.bbBand, width: raw.bbWidth }, low: { color: raw.bbBand, width: raw.bbWidth } } : { a: { color: raw[`${k}Color`], width: raw[`${k}Width`] }, b: { color: raw.macdSigColor, width: raw.macdWidth } },
}));
function cleanInds(list) {
  const seen = new Set();
  return list.slice(0, MOST).map((i) => makeInd(i?.type, i)).filter((i) => i && !seen.has(i.id) && seen.add(i.id));
}

/** Keeps known settings of the right kind and drops the rest, so an old or damaged save can't break the chart. */
function clean(raw) {
  const out = structuredClone(DARK);
  for (const k of Object.keys(DARK)) {
    const v = raw?.[k];
    if (k === 'inds') out.inds = cleanInds(Array.isArray(v) ? v : upgrade(raw ?? {}));
    else if (k === 'favs') out.favs = Array.isArray(v) ? [...new Set(v)].filter((t) => Object.hasOwn(LIB, t)) : [];
    else if (k === 'fib') {
      if (Array.isArray(v)) out.fib = v.slice(0, 24).filter((l) => Number.isFinite(l?.v) && isColor(l.color)).map((l) => ({ v: l.v, color: l.color, on: !!l.on }));
    } else if (typeof v === typeof DARK[k] && (typeof v !== 'number' || Number.isFinite(v)) && (!/^#/.test(DARK[k]) || isColor(v)) && (k !== 'lastColor' || !v || isColor(v))) out[k] = v;
  }
  return out;
}
const isColor = (c) => /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(c);

/** The look of a drawing without its place on the chart. */
const LOOK = { color: isColor, fill: isColor, profit: isColor, loss: isColor, opacity: Number.isFinite, width: Number.isFinite, style: Number.isFinite, size: Number.isFinite, fibFill: Number.isFinite, bold: isBool, italic: isBool, extL: isBool, extR: isBool, fib: Array.isArray };
function isBool(v) { return typeof v === 'boolean'; }
export const lookOf = (d) => structuredClone(Object.fromEntries(Object.entries(LOOK).filter(([k, ok]) => ok(d?.[k])).map(([k]) => [k, k === 'fib' ? clean({ fib: d.fib }).fib : d[k]])));

const read = (raw) => ({
  looks: {
    last: Object.fromEntries(Object.entries(raw?.looks?.last ?? {}).map(([t, l]) => [t, lookOf(l)])),
    saved: (Array.isArray(raw?.looks?.saved) ? raw.looks.saved : []).filter((l) => typeof l?.name === 'string' && typeof l.tool === 'string').slice(0, 60).map((l) => ({ tool: l.tool, name: l.name.slice(0, 40), look: lookOf(l.look) })),
  },
  prefs: clean(raw?.prefs),
  templates: (Array.isArray(raw?.templates) ? raw.templates : []).filter((t) => typeof t?.name === 'string').slice(0, 30).map((t) => ({ name: t.name.slice(0, 40), prefs: clean(t.prefs) })),
});
let saved = {};
try { saved = JSON.parse(localStorage.getItem('chart') ?? '{}'); } catch { /* use defaults */ }
export let { prefs: P, templates, looks } = read(saved);

const listeners = new Set();
export function onPrefs(fn) { listeners.add(fn); return () => listeners.delete(fn); }

let timer, owner = null;
function changed(push = true) {
  const text = JSON.stringify({ prefs: P, templates, looks });
  localStorage.setItem('chart', text);
  for (const fn of listeners) fn();
  clearTimeout(timer);
  if (push && S.user) timer = setTimeout(() => api('chart', { data: JSON.parse(text) }).catch(() => {}), 700);
}
export function setPref(k, v) { P[k] = v; changed(); }

// ---------- indicators on the chart ----------
export const indOf = (id) => P.inds.find((i) => i.id === id);
/** Adds one, or a copy of `from`. The same indicator can be on the chart more than once. */
export function addInd(type, from) {
  if (P.inds.length >= MOST) return null;
  const ind = makeInd(type, from ? { ...structuredClone(from), id: null } : {});
  P.inds = [...P.inds, ind];
  changed();
  return ind;
}
export function setInd(id, change) { const i = indOf(id); if (i) { Object.assign(i, change); changed(); } }
export function removeInd(id) { P.inds = P.inds.filter((i) => i.id !== id); changed(); }

export function restorePrefs(all) { P = clean(all); changed(); }

/** A template changes the look, not the bar length you are on. The ready-made ones also leave your indicators alone. */
export function applyTemplate(look, themeOnly = false) {
  const mine = themeOnly ? { inds: P.inds, fib: P.fib, fibFill: P.fibFill, type: P.type } : {};
  P = clean({ ...look, ...mine, favs: P.favs, interval: P.interval });
  changed();
}
/** New drawings start the way you last styled that tool, like on TradingView. */
export function keepLook(tool, look) { looks.last[tool] = look; changed(); }
export function forgetLook(tool) { delete looks.last[tool]; changed(); }
export function saveLook(tool, name, look) { looks.saved = [...looks.saved.filter((l) => l.tool !== tool || l.name !== name), { tool, name, look }].slice(-60); changed(); }
export function dropLook(tool, name) { looks.saved = looks.saved.filter((l) => l.tool !== tool || l.name !== name); changed(); }
export function saveTemplate(name) {
  templates = [...templates.filter((t) => t.name !== name), { name, prefs: structuredClone(P) }].slice(-30);
  changed();
}
export function dropTemplate(name) { templates = templates.filter((t) => t.name !== name); changed(); }

/** Loads the account's chart after signing in. An account without one keeps what this browser shows. */
export async function loadPrefs() {
  const id = S.user?.id ?? null;
  if (id === owner) return;
  owner = id;
  clearTimeout(timer); // never save one account's pending change to another
  if (!id) return;
  try {
    const { data } = await api('chart');
    if (data) { ({ prefs: P, templates, looks } = read(data)); changed(false); } else changed();
  } catch { owner = null; }
}

export function rgba(c, alpha = 1) {
  const n = (i) => parseInt(c.slice(i, i + 2), 16);
  return `rgba(${n(1)},${n(3)},${n(5)},${+((c.length > 7 ? n(7) / 255 : 1) * alpha).toFixed(3)})`;
}
