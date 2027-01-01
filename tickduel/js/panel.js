import { h, toast } from './dom.js';
import { P, BUILT_IN, DEFAULTS, indOf, addInd, setInd, templates, looks, setPref, restorePrefs, applyTemplate, saveTemplate, dropTemplate, forgetLook, saveLook, dropLook, lookOf } from './prefs.js';
import { swatch, popup, closePopup, svg } from './popup.js';
import { LIB, IND_GROUPS, SOURCES, makeInd } from './indicators.js';
import { openDialog } from './dialog.js';
import { TOOLS } from './tools.js';

const STYLES = [[0, 'Solid'], [1, 'Dotted'], [2, 'Dashed'], [3, 'Long dashes'], [4, 'Sparse dots']];
const WIDTHS = [1, 2, 3, 4].map((n) => [n, `${n} px`]);
export const TYPES = [['candles', 'Candles'], ['hollow', 'Hollow candles'], ['heikin', 'Heikin Ashi'], ['bars', 'Bars'], ['line', 'Line'], ['step', 'Step line'], ['area', 'Area'], ['baseline', 'Baseline']];

const row = (label, ...kids) => h('div', { class: 'set-row' }, h('span', {}, label), h('div', { class: 'set-ctl' }, kids));
const tick = (k, label) => h('label', { class: 'set-row set-tick' }, h('span', {}, label), h('input', { type: 'checkbox', checked: P[k], onchange: (e) => setPref(k, e.target.checked) }));
const col = (k, label) => swatch(label, P[k], (c) => setPref(k, c));
const pick = (k, opts, label) => { const s = h('select', { 'aria-label': label, onchange: () => setPref(k, typeof opts[0][0] === 'number' ? Number(s.value) : s.value) }, opts.map(([v, t]) => h('option', { value: v }, t))); s.value = P[k]; return s; };
const num = (k, min, max, label) => h('input', { type: 'number', class: 'set-num', min, max, value: P[k], 'aria-label': label, onchange: (e) => { const v = Math.min(max, Math.max(min, Math.round(Number(e.target.value)) || min)); e.target.value = v; setPref(k, v); } });
const check = (k, label) => h('input', { type: 'checkbox', checked: P[k], 'aria-label': `Show ${label}`, onchange: (e) => setPref(k, e.target.checked) });
const pair = (on, label, a, b) => row(label, check(on, label), col(a, `${label} up`), col(b, `${label} down`));
const head = (t) => h('h4', {}, t);

// ---------- chart settings ----------
const TABS = {
  Symbol: () => [
    row('Chart type', pick('type', TYPES, 'Chart type')),
    head('Candles and bars'), pair('bodyOn', 'Body', 'up', 'down'), pair('borderOn', 'Borders', 'borderUp', 'borderDown'), pair('wickOn', 'Wick', 'wickUp', 'wickDown'),
    head('Line and area'), row('Line', col('line', 'Line colour'), pick('lineWidth', WIDTHS, 'Line width')), row('Area fill', col('fill', 'Area fill')), row('Baseline', col('baseUp', 'Above baseline'), col('baseDown', 'Below baseline')),
  ],
  'Status line': () => [tick('nameOn', 'Symbol name'), tick('ohlcOn', 'Open, high, low, close'), tick('indOn', 'Indicator names and values')],
  'Scales and lines': () => [
    head('Price scale'), row('Scale type', pick('scale', [[0, 'Regular'], [1, 'Logarithmic'], [2, 'Percent'], [3, 'Indexed to 100']], 'Scale type')), row('Placement', pick('side', [['right', 'Right'], ['left', 'Left']], 'Price scale side')), tick('invert', 'Invert scale'),
    head('Last price'), row('Price line', check('lastOn', 'last price line'), col('lastColor', 'Price line colour'), pick('lastStyle', STYLES, 'Price line style')), tick('countdown', 'Countdown to bar close'),
  ],
  Canvas: () => [
    row('Background', pick('bgType', [['solid', 'Solid'], ['gradient', 'Gradient']], 'Background type'), col('bg', 'Background'), col('bg2', 'Gradient end')),
    row('Vertical grid lines', check('vOn', 'vertical grid'), col('v', 'Vertical grid colour'), pick('vStyle', STYLES, 'Vertical grid style')), row('Horizontal grid lines', check('hOn', 'horizontal grid'), col('hh', 'Horizontal grid colour'), pick('hStyle', STYLES, 'Horizontal grid style')),
    row('Crosshair', col('cross', 'Crosshair colour'), pick('crossWidth', WIDTHS, 'Crosshair width'), pick('crossStyle', STYLES, 'Crosshair style')), row('Crosshair label', col('crossLabel', 'Crosshair label')), tick('crossMagnet', 'Crosshair snaps to close'),
    row('Watermark', check('markOn', 'watermark'), col('mark', 'Watermark colour'), num('markSize', 16, 160, 'Watermark size')),
    head('Scales'), row('Text', col('scaleText', 'Scale text colour'), num('fontSize', 8, 20, 'Scale text size')), row('Lines', col('scaleLine', 'Scale line colour')),
    head('Margins'), row('Top %', num('marginTop', 0, 40, 'Top margin')), row('Bottom %', num('marginBottom', 0, 40, 'Bottom margin')), row('Right, in bars', num('rightGap', 0, 60, 'Right margin')),
  ],
  Trading: () => [
    row('Your position', check('posOn', 'position line'), col('posColor', 'Position line colour'), pick('posStyle', STYLES, 'Position line style')),
    row('Your trades', check('fillsOn', 'trades'), col('buy', 'Buy marker'), col('sell', 'Sell marker')), row('Marker size', num('fillSize', 4, 16, 'Marker size')),
  ],
};

const nameForm = (label, save) => {
  const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Name', 'aria-label': 'Template name' });
  return h('form', { class: 'tpl-save', onsubmit: (e) => { e.preventDefault(); const n = name.value.trim(); if (!n) { name.focus(); return; } save(n); closePopup(); toast(`${n} saved`); } }, name, h('button', { class: 'tvd-b ok' }, label));
};
const footButton = (text, content) => { const b = h('button', { type: 'button', class: 'tvd-b', 'aria-haspopup': 'true', onclick: () => popup(b, content()) }, text, h('span', { class: 'caret' })); return b; };

function templatePicker(after) {
  const card = (label, look, own) => h('div', { class: 'tpl' },
    h('button', { type: 'button', onclick: () => { applyTemplate(look, !own); closePopup(); after?.(); toast(`${label} applied`); } }, thumb({ ...BASE, ...look }), h('span', {}, label)),
    own && h('button', { type: 'button', class: 'tpl-x', 'aria-label': `Delete ${label}`, onclick: (e) => { dropTemplate(label); e.target.closest('.tpl').remove(); } }, '×'));
  return h('div', { class: 'tpl-pop' }, nameForm('Save', saveTemplate),
    templates.length > 0 && [head('Your templates'), h('div', { class: 'tpls' }, templates.map((t) => card(t.name, t.prefs, true)))],
    head('Ready-made'), h('div', { class: 'tpls' }, BUILT_IN.map(([n, look]) => card(n, look))));
}
export const templatesAt = (anchor) => popup(anchor, templatePicker());

export function openSettings(start = 'Symbol') {
  const before = structuredClone(P);
  openDialog({ title: 'Settings', side: true, tabs: TABS, start, footer: (redraw) => footButton('Template', () => templatePicker(redraw)), onOk: () => {}, onCancel: () => restorePrefs(before) });
}

// ---------- indicators ----------
export const indName = (ind) => LIB[ind.type].name;

/** The indicator library: search or pick a group, click to add. The same one can be added more than once. */
export function openIndicators() {
  let text = '';
  const all = Object.values(LIB).sort((a, b) => a.name.localeCompare(b.name));
  const list = (group, redraw) => {
    const q = text.trim().toLowerCase();
    // The short name first, so "rsi" finds RSI before everything that only mentions it.
    const rank = (d) => (d.short.toLowerCase() === q ? 0 : d.short.toLowerCase().startsWith(q) || d.name.toLowerCase().startsWith(q) ? 1 : 2);
    const found = q ? all.filter((d) => `${d.name} ${d.short} ${d.group}`.toLowerCase().includes(q)).sort((a, b) => rank(a) - rank(b)) : all.filter((d) => group === 'All' || (group === 'Favorites' ? P.favs.includes(d.id) : d.group === group));
    if (!found.length) return [h('p', { class: 'mute lib-none' }, q ? `Nothing called "${text.trim()}".` : 'Click the star next to an indicator to keep it here.')];
    return found.map((d) => {
      const fav = P.favs.includes(d.id), n = P.inds.filter((i) => i.type === d.id).length;
      return h('div', { class: 'lib-row' },
        h('button', { type: 'button', class: 'lib-star', 'aria-label': `${d.name}: favorite`, 'aria-pressed': String(fav), onclick: () => { setPref('favs', fav ? P.favs.filter((x) => x !== d.id) : [...P.favs, d.id]); redraw(); } }, svg('M14 4l3.100 6.400 7 1-5.100 4.900 1.200 7L14 20l-6.200 3.300 1.200-7-5.100-4.900 7-1z'.replace(/(\.\d)00/g, '$1'))),
        h('button', { type: 'button', class: 'lib-name', onclick: () => { if (addInd(d.id)) { toast(`${d.name} added`); redraw(); } else toast('That is the most indicators one chart can hold. Remove one first.'); } }, h('span', {}, d.name), h('small', {}, n ? `On chart${n > 1 ? ` ×${n}` : ''}` : d.short)));
    });
  };
  const tab = (group) => () => {
    const box = h('div', { class: 'lib' });
    const draw = () => box.replaceChildren(...list(group, draw));
    const find = h('input', { type: 'search', class: 'lib-find', placeholder: 'Search indicators', 'aria-label': 'Search indicators', value: text, 'data-enter': '', oninput: () => { text = find.value; draw(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); if (text.trim()) box.querySelector('.lib-name')?.click(); } } });
    draw();
    return [find, box];
  };
  openDialog({ title: 'Indicators', side: true, start: 'All', tabs: Object.fromEntries(['Favorites', 'All', ...IND_GROUPS].map((g) => [g, tab(g)])) });
  if (matchMedia('(pointer: fine)').matches) document.querySelector('.lib-find')?.focus();
}

export function openIndicator(id) {
  const ind = indOf(id);
  if (!ind) return;
  const d = LIB[ind.type], before = structuredClone(P);
  const live = () => indOf(id), put = (part, k, v) => setInd(id, { [part]: { ...live()[part], [k]: v } });
  const choose = (label, value, opts, fn) => { const s = h('select', { 'aria-label': label, onchange: () => fn(typeof opts[0][0] === 'number' ? Number(s.value) : s.value) }, opts.map(([v, t]) => h('option', { value: v }, t))); s.value = value; return s; };
  const tabs = {
    Inputs: () => [
      ...d.inputs.map(([k, label, def, min, max, step]) => row(label, Array.isArray(min)
        ? choose(label, live().in[k], min.map((x) => [x, x]), (v) => put('in', k, v))
        : h('input', { type: 'number', class: 'set-num', min, max, step, value: live().in[k], 'aria-label': label, onchange: (e) => { const n = Number(e.target.value), v = e.target.value === '' || !Number.isFinite(n) ? def : Math.min(max, Math.max(min, step % 1 ? n : Math.round(n))); e.target.value = v; put('in', k, v); } }))),
      d.src && row('Source', choose('Source', live().in.src, SOURCES, (v) => put('in', 'src', v))),
      !d.inputs.length && !d.src && h('p', { class: 'mute' }, 'This one has nothing to set here. Its colours are under Style.'),
    ],
    Style: () => [
      ...d.plots.map((p) => {
        const st = () => live().st[p.k], set = (o) => put('st', p.k, { ...st(), ...o }), bars = ['hist', 'vol'].includes(p.kind);
        return row(p.label, h('input', { type: 'checkbox', checked: st().on, 'aria-label': `Show ${p.label}`, onchange: (e) => set({ on: e.target.checked }) }),
          bars ? h('small', { class: 'mute' }, "Your bars' colours") : swatch(`${p.label} colour`, st().color, (c) => set({ color: c })),
          !bars && p.kind !== 'col' && choose(`${p.label} ${p.kind === 'dots' ? 'size' : 'width'}`, st().width, [...new Set([1, 2, 3, 4, p.width])].sort((a, b) => a - b).map((n) => [n, `${n} px`]), (v) => set({ width: v })),
          ['line', 'step'].includes(p.kind) && choose(`${p.label} style`, st().style, STYLES, (v) => set({ style: v })));
      }),
      d.fill && row('Background', h('input', { type: 'checkbox', checked: live().fill, 'aria-label': 'Show background', onchange: (e) => setInd(id, { fill: e.target.checked }) })),
      d.levels.length > 0 && head('Levels'),
      ...d.levels.map((_, n) => row(['Upper', 'Middle', 'Lower'][d.levels.length === 1 ? 1 : n], h('input', { type: 'number', step: 'any', class: 'set-num', value: live().lv[n], 'aria-label': `Level ${n + 1}`, onchange: (e) => { const v = Number(e.target.value); if (e.target.value !== '' && Number.isFinite(v)) setInd(id, { lv: live().lv.map((x, i) => (i === n ? v : x)) }); else e.target.value = live().lv[n]; } }))),
    ],
  };
  openDialog({
    title: d.name, tabs,
    footer: (redraw) => footButton('Defaults', () => h('div', { class: 'menu' }, h('button', { type: 'button', onclick: () => { const { in: inputs, st, lv, fill } = makeInd(ind.type); setInd(id, { in: inputs, st, lv, fill }); closePopup(); redraw(); } }, 'Reset settings'))),
    onOk: () => {}, onCancel: () => restorePrefs(before),
  });
}

// ---------- drawing settings ----------
/** The look a tool starts with: how you last styled it, or the chart's own colours. */
export function startLook(tool) {
  const color = (TOOLS[tool].color?.() ?? P.toolColor).slice(0, 7);
  return { color, fill: color, opacity: P.toolFill, width: P.toolWidth, style: P.toolStyle, size: P.toolText, ...structuredClone(looks.last[tool] ?? {}) };
}
const FILLS = ['channel', 'gannbox', 'xabcd', 'prange', 'trange', 'rect', 'ellipse', 'circle', 'triangle', 'up', 'down', 'flag'];
const LEVELS = ['fib', 'fibext', 'fibchannel', 'fibfan', 'fibcircles'];

function drawingTabs(d, chart) {
  const t = TOOLS[d.tool], set = (o) => Object.assign(d, o);
  const color = (k, label, fallback) => swatch(label, d[k] ?? fallback, (c) => set({ [k]: c.slice(0, 7) }), false);
  const list = (k, opts, label) => { const s = h('select', { 'aria-label': label, onchange: () => set({ [k]: Number(s.value) }) }, opts.map(([v, n]) => h('option', { value: v }, n))); s.value = d[k]; return s; };
  const box = (k, label) => h('label', { class: 'set-row set-tick' }, h('span', {}, label), h('input', { type: 'checkbox', checked: d[k], onchange: (e) => set({ [k]: e.target.checked }) }));
  const filled = (k, label) => swatch(label, d[k] + Math.round(d.opacity * 2.55).toString(16).padStart(2, '0'), (c) => set({ [k]: c.slice(0, 7), opacity: c.length > 7 ? Math.round(parseInt(c.slice(7), 16) / 2.55) : 100 }));
  const tabs = {
    Style: (redraw) => {
      const out = [];
      if (t.place) out.push(row('Target', color('profit', 'Target colour', P.up)), row('Stop', color('loss', 'Stop colour', P.down)), row('Opacity %', h('input', { type: 'number', class: 'set-num', min: 0, max: 100, value: d.opacity, 'aria-label': 'Opacity', onchange: (e) => set({ opacity: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }) })));
      else if (!t.text) out.push(row('Line', color('color', 'Line colour'), list('width', [1, 2, 3, 4, 6].map((n) => [n, `${n} px`]), 'Width'), t.n > 0 && list('style', STYLES, 'Style')));
      if (FILLS.includes(d.tool)) out.push(row('Background', filled('fill', 'Background')));
      if (d.tool === 'trend') out.push(box('extL', 'Extend left line'), box('extR', 'Extend right line'));
      if (LEVELS.includes(d.tool)) {
        d.fib ??= structuredClone(P.fib);
        const put = (i, c) => set({ fib: d.fib.map((x, j) => (j === i ? { ...x, ...c } : x)) });
        out.push(head('Levels'), h('div', { class: 'fibs' }, d.fib.map((l, i) => h('div', {}, h('input', { type: 'checkbox', checked: l.on, 'aria-label': `Show level ${l.v}`, onchange: (e) => put(i, { on: e.target.checked }) }),
          h('input', { type: 'number', step: 'any', value: l.v, 'aria-label': 'Level', onchange: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) put(i, { v }); } }), swatch(`Colour of level ${l.v}`, l.color, (c) => put(i, { color: c.slice(0, 7) }), false)))),
        d.fib.length < 24 && h('button', { type: 'button', class: 'tvd-b', onclick: () => { set({ fib: [...d.fib, { v: 2, color: '#787b86', on: true }] }); redraw(); } }, 'Add level'),
        row('Background %', h('input', { type: 'number', class: 'set-num', min: 0, max: 100, value: d.fibFill ?? P.fibFill, 'aria-label': 'Background opacity', onchange: (e) => set({ fibFill: Math.max(0, Math.min(100, Number(e.target.value) || 0)) }) })));
      }
      return out;
    },
  };
  if (t.text || t.label) tabs.Text = () => [
    row('Font', color('color', 'Text colour'), list('size', [...new Set([10, 11, 12, 14, 16, 20, 24, 28, 32, 40, d.size])].sort((a, b) => a - b).map((n) => [n, String(n)]), 'Text size'),
      ...[['bold', 'B'], ['italic', 'I']].map(([k, s]) => h('button', { type: 'button', class: `tv-btn ${k}`, 'aria-label': k, 'aria-pressed': String(!!d[k]), onclick: (e) => { set({ [k]: !d[k] }); e.currentTarget.setAttribute('aria-pressed', String(d[k])); } }, s))),
    h('input', { type: 'text', maxlength: 200, class: 'set-text', placeholder: 'Add text', 'aria-label': 'Text', value: d.text ?? '', oninput: (e) => set({ text: e.target.value }) }),
  ];
  if (t.text) delete tabs.Style;
  if (t.n > 0 && t.n < 99) tabs.Coordinates = () => d.pts.map((p, i) => {
    const two = (n) => String(n).padStart(2, '0'), at = new Date(p.t);
    const price = h('input', { type: 'number', step: chart.tick(), class: 'set-price', value: +p.p.toFixed(4), 'aria-label': `Price ${i + 1}`, onchange: () => { const v = Number(price.value); if (Number.isFinite(v) && v > 0) d.pts[i] = { ...d.pts[i], p: v }; } });
    const time = h('input', { type: 'time', step: 1, value: [at.getHours(), at.getMinutes(), at.getSeconds()].map(two).join(':'), 'aria-label': `Time ${i + 1}`, onchange: () => { const [a, b, c = 0] = time.value.split(':').map(Number); if (!Number.isFinite(a + b + c)) return; const n = new Date(d.pts[i].t); n.setHours(a, b, c, 0); d.pts[i] = { ...d.pts[i], t: +n }; if (t.place && i !== 1) d.pts[i ? 0 : 2].t = +n; } });
    return row(t.place ? ['Entry', 'Target', 'Stop'][i] : `#${i + 1} price, time`, price, time);
  });
  return tabs;
}
/** Opens the settings of one drawing. `done(changed)` runs when the window closes. */
export function openDrawing(d, chart, start, done) {
  const before = structuredClone(d);
  const put = (look) => { Object.assign(d, structuredClone(look)); closePopup(); };
  openDialog({
    title: TOOLS[d.tool].name, tabs: drawingTabs(d, chart), start,
    footer: (redraw) => footButton('Template', () => h('div', { class: 'tpl-pop' }, nameForm('Save', (n) => saveLook(d.tool, n, lookOf(d))),
      h('div', { class: 'menu' }, h('button', { type: 'button', onclick: () => { forgetLook(d.tool); for (const k of Object.keys(lookOf(d))) delete d[k]; put(startLook(d.tool)); redraw(); } }, 'Apply default'),
        looks.saved.filter((l) => l.tool === d.tool).map((l) => h('div', { class: 'tpl-line' }, h('button', { type: 'button', onclick: () => { put(l.look); redraw(); } }, l.name), h('button', { type: 'button', class: 'tpl-del', 'aria-label': `Delete ${l.name}`, onclick: (e) => { dropLook(d.tool, l.name); e.target.parentElement.remove(); } }, '×')))))),
    onOk: () => done(true),
    onCancel: () => { for (const k of Object.keys(d)) delete d[k]; Object.assign(d, before); done(false); },
  });
}

const BASE = DEFAULTS;

/** A tiny picture of a template. */
function thumb(t) {
  const c = h('canvas', { width: 156, height: 84, 'aria-hidden': 'true' }), g = c.getContext('2d');
  g.fillStyle = t.bg; g.fillRect(0, 0, 156, 84);
  if (t.hOn) { g.fillStyle = t.hh; for (const y of [21, 42, 63]) g.fillRect(0, y, 156, 1); }
  [[58, 44], [44, 52], [52, 34], [34, 40], [40, 22], [22, 30], [30, 46], [46, 28], [28, 16]].forEach(([o, e], i) => {
    const x = 12 + i * 15.5, up = e < o, y = Math.min(o, e), hh = Math.abs(o - e);
    g.fillStyle = up ? t.borderUp : t.borderDown; g.fillRect(x + 4, y - 7, 1.5, hh + 14); g.fillRect(x, y, 9.5, hh);
    g.fillStyle = up ? t.up : t.down; g.fillRect(x + 1, y + 1, 7.5, hh - 2);
  });
  return c;
}
