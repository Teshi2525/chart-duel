import { createChart, createTextWatermark, CandlestickSeries, BarSeries, LineSeries, AreaSeries, BaselineSeries, HistogramSeries } from '../vendor/lightweight-charts.js';
import { h, pnlText, toast } from './dom.js';
import { S, HOME, fmtPrice, serverNow } from './state.js';
import { P, BUILT_IN, templates, onPrefs, indOf, addInd, setInd, removeInd, setPref, applyTemplate, keepLook, lookOf, rgba } from './prefs.js';
import { TOOLS, GROUPS, paint, touches, dashOf } from './tools.js';
import { popup, closePopup, swatch, svg, contextMenu } from './popup.js';
import { openSettings, openIndicators, openIndicator, openDrawing, startLook, templatesAt, indName, TYPES } from './panel.js';
import { LIB, barsOf, runInd, indTitle } from './indicators.js';
import { openDialog, closeDialog } from './dialog.js';

const SPANS = [[5, '5s'], [15, '15s'], [30, '30s'], [60, '1m'], [120, '2m'], [300, '5m']];
const ICON = {
  cursor: 'M7 4v17l4-4 3 7 3-1-3-7h6z', magnet: 'M7 5v9a7 7 0 0 0 14 0V5h-5v9a2 2 0 0 1-4 0V5zM7 9h5M16 9h5', keep: 'M6 22l3-8 9-9 4 4-9 9zM18 22h6', lock: 'M8 13V9a6 6 0 0 1 12 0v4M6 13h16v11H6z',
  eye: 'M3 14s4-7 11-7 11 7 11 7-4 7-11 7S3 14 3 14zM11 14a3 3 0 1 0 6 0 3 3 0 0 0-6 0', bin: 'M6 8h16M11 8V5h6v3M8 8l1 16h10l1-16M12 12v8M16 12v8', undo: 'M10 6 5 11l5 5M5 11h11a6 6 0 0 1 0 12h-4', redo: 'M18 6l5 5-5 5M23 11H12a6 6 0 0 0 0 12h4',
  gear: 'M14 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8M14 3v4M14 21v4M3 14h4M21 14h4M6.200 6.200l2.900 2.900M18.900 18.900l2.900 2.900M21.800 6.200l-2.900 2.900M9.100 18.900l-2.900 2.900', pencil: 'M5 23l2-7L18 5l5 5-11 11zM15 8l5 5', dots: 'M7 14h.01M14 14h.01M21 14h.01', list: 'M4 8l10-5 10 5-10 5zM4 14l10 5 10-5M4 20l10 5 10-5', up: 'M14 23V5M7 12l7-7 7 7', plus: 'M14 6v16M6 14h16', text: 'M6 8V5h16v3M14 5v18M11 23h6', reset: 'M5 11V5h6M23 11V5h-6M5 17v6h6M23 17v6h-6', copy: 'M10 10h13v13H10zM18 10V5H5v13h5',
}; for (const k in ICON) ICON[k] = ICON[k].replace(/(\.\d)00/g, '$1');

// Shared by every chart on the page, so a tool setting stays the same from match to match.
const mode = { magnet: false, keep: false, locked: false, hidden: false, last: {} };
const store = {
  load(sym) { try { const v = JSON.parse(localStorage.getItem(`draw:${sym}`) ?? '[]'); return Array.isArray(v) ? v.filter((d) => TOOLS[d?.tool] && Array.isArray(d.pts) && d.pts.every((p) => Number.isFinite(p?.t) && Number.isFinite(p?.p))) : []; } catch { return []; } },
  save(sym, list) { try { localStorage.setItem(`draw:${sym}`, pack(list)); } catch { toast('This browser is out of space for drawings.'); } },
};
const pack = (list) => JSON.stringify(list.map(({ box, ...d }) => d));
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), CMD = MAC ? '⌘' : 'Ctrl+', ALT = MAC ? '⌥' : 'Alt+';
const zone = () => new Date().getTimezoneOffset() * 60;
const clear = 'rgba(0,0,0,0)';

/** A chart in the player's own TradingView look, with drawing tools. Prices come in as ticks. */
export class Chart {
  constructor(host) {
    this.fills = []; this.symbol = HOME; this.tool = null; this.picked = null; this.making = null; this.drag = null; this.hover = null;
    this.past = []; this.future = []; this.drawings = []; this.extra = [];
    this.build(host);
    this.api = createChart(this.el, { autoSize: true, handleScroll: { vertTouchDrag: false } });
    this.api.subscribeCrosshairMove((m) => { this.at = m.time ?? null; });
    this.off = onPrefs(() => this.restyle());
    this.keys = (e) => this.onKey(e);
    addEventListener('keydown', this.keys);
    this.show(HOME);
  }

  destroy() { this.off(); removeEventListener('keydown', this.keys); closePopup(); closeDialog(); clearTimeout(this.hold); this.api.remove(); this.root.remove(); this.dead = true; }

  build(host) {
    const btn = (icon, label, fn) => h('button', { type: 'button', class: 'tv-btn', 'aria-label': label, title: label, onclick: fn }, svg(ICON[icon] ?? TOOLS[icon].icon));
    const flag = (k, icon, label) => { const b = btn(icon, label, () => { mode[k] = !mode[k]; b.setAttribute('aria-pressed', String(mode[k])); if (k === 'hidden' || k === 'locked') this.pick(null); }); b.setAttribute('aria-pressed', String(mode[k])); return b; };
    this.spans = h('div', { class: 'tv-spans', role: 'group', 'aria-label': 'Bar length' }, SPANS.map(([s, t]) => h('button', { type: 'button', class: 'tv-btn', 'data-s': s, onclick: () => setPref('interval', s) }, t)));
    this.typeBtn = h('button', { type: 'button', class: 'tv-btn', title: 'Chart type', 'aria-haspopup': 'true', onclick: () => popup(this.typeBtn, h('div', { class: 'menu' }, TYPES.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(P.type === v), onclick: () => { setPref('type', v); closePopup(); } }, t)))) });
    const ind = h('button', { type: 'button', class: 'tv-btn', title: 'Indicators', onclick: () => openIndicators() }, 'Indicators');
    this.undoBtn = btn('undo', 'Undo drawing', () => this.step(this.past, this.future));
    this.redoBtn = btn('redo', 'Redo drawing', () => this.step(this.future, this.past));
    this.toolBtns = GROUPS.map(([name, ids]) => {
      const main = h('button', { type: 'button', class: 'tv-btn', 'aria-haspopup': 'true', onclick: () => popup(main, h('div', { class: 'menu tools' }, h('b', {}, name), ids.map((id) => h('button', { type: 'button', 'aria-pressed': String(this.tool === id), onclick: () => { mode.last[name] = id; closePopup(); this.use(id); } }, svg(TOOLS[id].icon), TOOLS[id].name))), 'right') });
      return { main, name, ids };
    });
    this.cursor = btn('cursor', 'Select and move', () => this.use(null));
    this.tools = h('div', { class: 'tv-tools', role: 'toolbar', 'aria-label': 'Drawing tools' }, this.cursor, this.toolBtns.map((t) => t.main), h('hr'),
      flag('magnet', 'magnet', 'Magnet: snap to bar prices'), flag('keep', 'keep', 'Stay in drawing mode'), flag('locked', 'lock', 'Lock all drawings'), flag('hidden', 'eye', 'Hide all drawings'),
      btn('bin', 'Remove all drawings', () => this.removeAll()));
    const pen = btn('pencil', 'Drawing tools', () => this.root.classList.toggle('tools-open')); pen.classList.add('tv-pen');
    this.gear = btn('gear', 'Chart settings', () => openSettings()); this.gear.classList.add('tv-gear');
    const looksBtn = h('button', { type: 'button', class: 'tv-btn', 'aria-haspopup': 'true', onclick: () => templatesAt(looksBtn) }, 'Templates');
    this.stage = h('div', { class: 'tv-stage' }, this.el = h('div', { class: 'tv-chart' }), this.ink = h('canvas', { class: 'tv-ink', 'aria-hidden': 'true' }), this.legend = h('div', { class: 'tv-legend' }), this.count = h('div', { class: 'tv-count' }), this.bar = h('div', { class: 'tv-bar', hidden: true }));
    this.root = h('div', { class: 'tv' },
      h('div', { class: 'tv-top' }, pen, this.spans, this.typeBtn, ind, looksBtn, h('span', { class: 'tv-gap' }), this.undoBtn, this.redoBtn, btn('list', 'Object list', () => this.objects()), btn('reset', 'Reset view', () => this.reset()), this.gear),
      h('div', { class: 'tv-mid' }, this.tools, this.stage));
    host.replaceChildren(this.root);
    this.pointer();
    this.use(null);
  }

  tick() { return S.inst[this.symbol].tick; }
  reset() { this.api.timeScale().resetTimeScale(); this.api.priceScale(P.side).applyOptions({ autoScale: true }); this.api.timeScale().scrollToRealTime(); }

  show(symbol) {
    closeDialog();
    this.cancel();
    this.sel = null;
    this.symbol = symbol;
    this.past = []; this.future = [];
    this.drawings = store.load(symbol);
    this.pick(null);
    this.restyle();
    this.reset();
  }

  // ---------- look ----------
  restyle() {
    if (this.dead) return;
    const { api } = this, inst = S.inst[this.symbol], seriesKey = JSON.stringify([this.symbol, P.type, P.side, P.inds.map((i) => [i.id, i.type, i.lv])]);
    const font = "-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
    const edge = { borderColor: rgba(P.scaleLine), mode: P.scale, invertScale: P.invert, scaleMargins: { top: P.marginTop / 100, bottom: P.marginBottom / 100 } };
    api.applyOptions({
      layout: { background: P.bgType === 'gradient' ? { type: 'gradient', topColor: rgba(P.bg), bottomColor: rgba(P.bg2) } : { type: 'solid', color: rgba(P.bg) }, textColor: rgba(P.scaleText), fontSize: P.fontSize, fontFamily: font, panes: { separatorColor: rgba(P.scaleLine) } },
      grid: { vertLines: { visible: P.vOn, color: rgba(P.v), style: P.vStyle }, horzLines: { visible: P.hOn, color: rgba(P.hh), style: P.hStyle } },
      crosshair: { mode: P.crossMagnet ? 1 : 0, ...Object.fromEntries(['vertLine', 'horzLine'].map((k) => [k, { color: rgba(P.cross), width: P.crossWidth, style: P.crossStyle, labelBackgroundColor: P.crossLabel.slice(0, 7) }])) },
      leftPriceScale: { visible: P.side === 'left', ...edge }, rightPriceScale: { visible: P.side === 'right', ...edge },
      timeScale: { borderColor: rgba(P.scaleLine), timeVisible: true, secondsVisible: P.interval < 60, rightOffset: P.rightGap, minBarSpacing: 1 },
    });
    this.root.style.setProperty('--tv-bg', P.bg); this.root.style.setProperty('--tv-text', P.scaleText); this.root.style.setProperty('--tv-line', P.scaleLine);
    if (seriesKey !== this.seriesKey) { this.seriesKey = seriesKey; this.makeSeries(); }
    const last = { priceLineVisible: P.lastOn, priceLineColor: P.lastColor ? rgba(P.lastColor) : '', priceLineStyle: P.lastStyle, priceLineWidth: 1, priceFormat: { type: 'custom', minMove: inst.tick, formatter: (p) => p.toLocaleString('en-US', { minimumFractionDigits: inst.decimals, maximumFractionDigits: inst.decimals }) } };
    const body = (c) => (P.bodyOn ? rgba(c) : clear);
    this.main.applyOptions({ ...last, ...({
      bars: { upColor: rgba(P.up), downColor: rgba(P.down), thinBars: false },
      line: { color: rgba(P.line), lineWidth: P.lineWidth }, step: { color: rgba(P.line), lineWidth: P.lineWidth, lineType: 1 },
      area: { lineColor: rgba(P.line), lineWidth: P.lineWidth, topColor: rgba(P.fill), bottomColor: rgba(P.fill, 0) },
      baseline: { topLineColor: rgba(P.baseUp), bottomLineColor: rgba(P.baseDown), topFillColor1: rgba(P.baseUp, 0.28), topFillColor2: rgba(P.baseUp, 0.05), bottomFillColor1: rgba(P.baseDown, 0.05), bottomFillColor2: rgba(P.baseDown, 0.28), lineWidth: P.lineWidth },
    }[P.type] ?? { upColor: P.type === 'hollow' ? clear : body(P.up), downColor: body(P.down), borderVisible: P.borderOn || P.type === 'hollow', borderUpColor: rgba(P.borderUp), borderDownColor: rgba(P.borderDown), wickVisible: P.wickOn, wickUpColor: rgba(P.wickUp), wickDownColor: rgba(P.wickDown) }) });
    for (const l of this.lines) {
      l.series.applyOptions(l.style());
      if (l.pane || l.under) l.series.priceScale().applyOptions({ mode: 0, invertScale: false, scaleMargins: l.under ? { top: 0.82, bottom: 0 } : { top: 0.12, bottom: 0.12 } });
    }
    const mark = { visible: P.markOn, horzAlign: 'center', vertAlign: 'center', lines: [{ text: inst.name, color: rgba(P.mark), fontSize: P.markSize }] };
    if (this.mark) this.mark.applyOptions(mark); else this.mark = createTextWatermark(api.panes()[0], mark);
    for (const b of this.spans.children) b.setAttribute('aria-pressed', String(Number(b.dataset.s) === this.span()));
    this.typeBtn.textContent = TYPES.find(([v]) => v === P.type)?.[1] ?? 'Candles';
    this.seen = null;
    this.feed();
  }
  span() { return SPANS.some(([s]) => s === P.interval) ? P.interval : 5; }

  makeSeries() {
    const { api } = this, on = { priceScaleId: P.side };
    for (const l of this.lines ?? []) api.removeSeries(l.series);
    if (this.main) api.removeSeries(this.main);
    this.lines = []; this.posLine = null;
    this.main = api.addSeries({ bars: BarSeries, line: LineSeries, step: LineSeries, area: AreaSeries, baseline: BaselineSeries }[P.type] ?? CandlestickSeries, on);
    const quiet = { lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false };
    let pane = 0;
    for (const { id, type, lv } of P.inds) {
      const d = LIB[type], at = d.pane ? ++pane : 0, own = [];
      for (const p of d.plots) {
        const bars = ['hist', 'col', 'vol'].includes(p.kind);
        const series = api.addSeries(bars ? HistogramSeries : LineSeries, { ...on, ...quiet, ...(d.under ? { priceScaleId: 'under' } : {}) }, at);
        own.push({
          key: id, pane: at, under: d.under, plot: p, digits: d.digits, series,
          style: () => {
            const i = indOf(id), st = i.st[p.k];
            return {
              ...quiet, visible: !i.hide && st.on, ...(at || d.under ? { priceFormat: this.format(d.digits) } : {}),
              ...(bars ? {} : { color: rgba(st.color), lineWidth: Math.min(4, Math.round(st.width)), lineStyle: st.style, lineType: p.kind === 'step' ? 1 : 0, lineVisible: p.kind === 'line' || p.kind === 'step', pointMarkersVisible: p.kind === 'dots', pointMarkersRadius: p.kind === 'dots' ? st.width : undefined }),
            };
          },
        });
      }
      for (const price of lv) own[0].series.createPriceLine({ price, color: '#787b86', lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
      if (d.fill || d.plots.some((p) => p.kind === 'trend')) own[0].series.attachPrimitive(new Shade(api, id, own));
      this.lines.push(...own);
    }
    api.panes().forEach((p, i) => p.setStretchFactor(i ? 1 : 4));
  }

  /** How an indicator writes its numbers: a fixed number of decimals, like a price ('px'), or short like 1.2K ('vol'). */
  format(digits) {
    if (digits === 'vol') return { type: 'volume' };
    const n = digits === 'px' ? S.inst[this.symbol].decimals : digits;
    return { type: 'price', precision: n, minMove: 10 ** -n };
  }

  // ---------- prices ----------
  /** Joins the 5 second candles into the chosen bar length and hands them to the chart. */
  feed() {
    const src = S.candles[this.symbol], end = src?.at(-1);
    if (!end) return;
    const key = end.join('|');
    if (this.seen === key && this.src === src) return;
    const fresh = this.seen === null || this.src !== src, ms = this.span() * 1000, tick = S.inst[this.symbol].tick;
    this.seen = key; this.src = src;
    const list = [];
    for (const [t, o, hi, lo, c, v = 0] of src) {
      const at = Math.floor(t / ms) * ms, b = list.at(-1);
      if (b?.t === at) { b.h = Math.max(b.h, hi * tick); b.l = Math.min(b.l, lo * tick); b.c = c * tick; b.v += v; } else list.push({ t: at, o: o * tick, h: hi * tick, l: lo * tick, c: c * tick, v });
    }
    const grew = !fresh && list.at(-1).t !== this.bars.at(-1).t;
    this.bars = list;
    const shown = P.type === 'heikin' ? heikin(list) : list;
    this.shown = shown;
    const row = (b) => { const time = b.t / 1000 - zone(); return ['line', 'step', 'area', 'baseline'].includes(P.type) ? { time, value: b.c } : { time, open: b.o, high: b.h, low: b.l, close: b.c }; };
    if (fresh || grew) { this.main.setData(shown.map(row)); if (P.type === 'baseline') this.main.applyOptions({ baseValue: { type: 'price', price: shown[0].c } }); } else this.main.update(row(shown.at(-1)));
    const bars = barsOf(list), now = {}, all = fresh || grew;
    const time = (i) => (i < list.length ? list[i].t : list.at(-1).t + (i - list.length + 1) * ms) / 1000 - zone();
    for (const l of this.lines) {
      const ind = indOf(l.key), v = (now[l.key] ??= runInd(ind, bars))[l.plot.k], was = l.now;
      l.now = v;
      const shade = { vol: (x, i) => rgba(bars.c[i] >= bars.o[i] ? P.up : P.down, 0.5), hist: (x, i) => rgba(x >= 0 ? P.up : P.down, (x >= 0 ? x >= (v[i - 1] ?? 0) : x <= (v[i - 1] ?? 0)) ? 0.9 : 0.45), col: () => rgba(ind.st[l.plot.k].color) }[l.plot.kind];
      const pt = (x, i) => (x === null ? { time: time(i) } : shade ? { time: time(i), value: x, color: shade(x, i) } : { time: time(i), value: x });
      // Some indicators also move earlier points while a bar forms, so look for that before only updating the last one.
      if (all || !was || was.length !== v.length || v.some((x, i) => i < v.length - 1 && x !== was[i])) l.series.setData(v.map(pt)); else l.series.update(pt(v.at(-1), v.length - 1));
    }
  }

  /** Called on every frame. */
  draw(position) {
    if (this.dead) return;
    this.feed();
    if (!this.bars) return;
    const tick = S.inst[this.symbol].tick;
    if (position && P.posOn) {
      const o = { price: position.avg * tick, color: P.posColor.slice(0, 7), lineWidth: 1, lineStyle: P.posStyle, axisLabelVisible: true, title: `${position.qty > 0 ? 'Long' : 'Short'} ${Math.abs(position.qty)}  ${pnlText(position.pnl)}` }, key = JSON.stringify(o);
      if (!this.posLine) this.posLine = this.main.createPriceLine(o); else if (key !== this.posKey) this.posLine.applyOptions(o);
      this.posKey = key;
    } else if (this.posLine) { this.main.removePriceLine(this.posLine); this.posLine = null; }
    this.drawLegend();
    this.drawInk();
  }

  drawLegend() {
    const last = this.shown.length - 1;
    let i = this.at === null || this.at === undefined ? last : this.shown.findIndex((b) => b.t / 1000 - zone() === this.at);
    if (i < 0) i = last;
    const b = this.shown[i], f = (p) => this.fmt(p), prev = this.shown[i - 1]?.c ?? b.o, d = b.c - prev, color = b.c >= b.o ? P.up : P.down;
    const shape = JSON.stringify([this.seriesKey, P.nameOn, P.ohlcOn, P.indOn, P.inds.map((i) => [indTitle(i), i.hide, Object.values(i.st).map((q) => q.on)]), this.sel, P.interval]);
    if (shape !== this.legendKey) { this.legendKey = shape; this.buildLegend(); }
    const put = (el, t, c) => { if (el.textContent !== t) el.textContent = t; if (el.dataset.c !== c) { el.dataset.c = c; el.style.color = c; } };
    if (this.ohlc) [b.o, b.h, b.l, b.c].map(f).concat(`${d < 0 ? '−' : '+'}${f(Math.abs(d))} (${((d / prev) * 100).toFixed(2)}%)`).forEach((t, n) => put(this.ohlc[n], t, color));
    // An indicator with its own pane has its name there, as on TradingView.
    let top = 0;
    const tops = this.api.panes().map((p) => { const t = top; top += p.getHeight() + 1; return t; });
    for (const [pane, el] of this.ownRows) { const t = `${tops[pane] - 4}px`; if (el.style.top !== t) el.style.top = t; }
    for (const [l, el] of this.indVals) {
      const ind = indOf(l.key), v = l.now?.[i];
      put(el, ind.hide ? '' : Number.isFinite(v) ? (l.pane || l.under ? l.series.priceFormatter().format(v) : f(v)) : '—', ['hist', 'vol'].includes(l.plot.kind) ? ((l.plot.kind === 'vol' ? b.c >= b.o : v >= 0) ? P.up : P.down) : ind.st[l.plot.k].color.slice(0, 7));
    }
    // The count sits right under the last price on the scale.
    const y = this.main.priceToCoordinate(this.bars[this.bars.length - 1].c), ms = this.span() * 1000, left = Math.max(0, Math.ceil((ms - (serverNow() % ms)) / 1000));
    this.count.hidden = !P.countdown || y === null || y > this.size().h - 20;
    if (!this.count.hidden) {
      const s = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
      if (this.count.textContent !== s) this.count.textContent = s;
      this.count.style.cssText = `top:${y + P.fontSize / 2 + 5}px;${P.side}:0;width:${this.api.priceScale(P.side).width()}px;font-size:${P.fontSize - 1}px`;
    }
  }
  buildLegend() {
    const mini = (icon, label, fn) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); fn(); } }, svg(ICON[icon]));
    const cell = (n) => [n && h('i', {}, n), h('span')];
    const cells = ['O', 'H', 'L', 'C', ''].map(cell);
    this.ohlc = P.ohlcOn ? cells.map((c) => c[1]) : null;
    this.indVals = []; this.ownRows = [];
    this.legend.replaceChildren(
      h('div', { class: `tv-row${this.sel === 'main' ? ' sel' : ''}`, 'data-key': 'main' }, P.nameOn && h('b', {}, `${S.inst[this.symbol].name} · ${SPANS.find(([s]) => s === this.span())[1]}`), h('em', {}, 'Live'), P.ohlcOn && h('span', { class: 'num tv-ohlc' }, cells),
        h('span', { class: 'tv-acts' }, mini('gear', 'Symbol settings', () => openSettings('Symbol')))),
      ...(P.indOn ? P.inds.map((ind) => this.inPane(ind, h('div', { class: `tv-row num${this.sel === ind.id ? ' sel' : ''}${ind.hide ? ' off' : ''}`, 'data-key': ind.id }, h('i', {}, indTitle(ind)),
        this.lines.filter((l) => l.key === ind.id && ind.st[l.plot.k].on).map((l) => { const v = h('span', { title: l.plot.label }); this.indVals.push([l, v]); return v; }),
        h('span', { class: 'tv-acts' }, mini('eye', ind.hide ? 'Show' : 'Hide', () => setInd(ind.id, { hide: !ind.hide })), mini('gear', 'Settings', () => openIndicator(ind.id)), mini('bin', 'Remove', () => this.removeInd(ind.id)))))) : []));
  }
  /** Remembers which rows belong to a lower pane, so they can be put at its top. */
  inPane(ind, el) { const pane = this.lines.find((l) => l.key === ind.id)?.pane; if (pane) { el.classList.add('low'); this.ownRows.push([pane, el]); } return el; }
  removeInd(id) { this.sel = null; removeInd(id); }
  fmt(p) { return fmtPrice(this.symbol, Math.round(p / S.inst[this.symbol].tick)); }

  // ---------- drawing ----------
  size() { return { x: P.side === 'left' ? this.api.priceScale('left').width() : 0, w: this.api.timeScale().width(), h: this.api.panes()[0].getHeight() }; }
  env() {
    const ts = this.api.timeScale(), b = this.bars, iv = this.span() * 1000, { w, h: hh } = this.size();
    const x0 = ts.logicalToCoordinate(0) ?? 0, step = (ts.logicalToCoordinate(1) ?? x0 + 6) - x0;
    const first = b[0].t, end = b.at(-1).t, n = b.length - 1;
    // Bars can have gaps after a lost connection, so look the time up instead of assuming even steps.
    const index = (t) => {
      if (t <= first) return (t - first) / iv;
      if (t >= end) return n + (t - end) / iv;
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].t <= t) lo = m; else hi = m; }
      return lo + (t - b[lo].t) / (b[hi].t - b[lo].t);
    };
    const time = (i) => { if (i <= 0) return first + i * iv; if (i >= n) return end + (i - n) * iv; const k = Math.floor(i); return b[k].t + (i - k) * (b[k + 1].t - b[k].t); };
    return { w, h: hh, iv, step, bars: b, fmt: (p) => this.fmt(p), X: (t) => x0 + index(t) * step, Y: (p) => this.main.priceToCoordinate(p) ?? NaN, T: (x) => time((x - x0) / step), PR: (y) => this.main.coordinateToPrice(y), bar: (x) => b[Math.max(0, Math.min(n, Math.round((x - x0) / step)))], range: Math.abs((this.main.coordinateToPrice(0) ?? 1) - (this.main.coordinateToPrice(hh) ?? 0)) };
  }
  drawInk() {
    const { x, w, h: hh } = this.size(), r = Math.min(devicePixelRatio || 1, 2), c = this.ink;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(hh * r)) { c.width = Math.round(w * r); c.height = Math.round(hh * r); }
    c.style.cssText = `left:${x}px;width:${w}px;height:${hh}px`;
    const ctx = c.getContext('2d'), e = this.env();
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, hh);
    if (P.fillsOn) this.drawFills(ctx, e);
    if (!mode.hidden) for (const d of this.drawings) paint(ctx, d, e);
    if (this.making) paint(ctx, this.making, e);
    if (this.sel && !this.making) {
      const own = this.lines.filter((l) => l.key === this.sel && !l.pane && !l.under), every = Math.max(1, Math.round(60 / (e.step || 6)));
      for (const now of this.sel === 'main' ? [this.shown.map((b) => b.c)] : own.map((l) => l.now)) now?.forEach((v, i) => {
        if (i % every || v === null) return;
        const q = e.X(this.bars[i].t);
        if (q < 0 || q > w) return;
        ctx.beginPath(); ctx.arc(q, e.Y(v), 3.5, 0, 7); ctx.fillStyle = P.bg.slice(0, 7); ctx.fill(); ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1.5; ctx.setLineDash([]); ctx.stroke();
      });
    }
    const dots = this.making ?? this.picked ?? this.hover;
    if (dots && !dots.hidden && !mode.hidden && TOOLS[dots.tool].n) for (const p of dots.pts) {
      ctx.beginPath(); ctx.arc(e.X(p.t), e.Y(p.p), 5, 0, 7); ctx.fillStyle = P.bg.slice(0, 7); ctx.fill(); ctx.strokeStyle = '#2962ff'; ctx.lineWidth = 1.5; ctx.setLineDash(dashOf(0)); ctx.stroke();
    }
  }
  drawFills(ctx, e) {
    const tick = S.inst[this.symbol].tick, z = P.fillSize, ms = this.span() * 1000;
    for (const f of this.fills) {
      if (f.symbol !== this.symbol) continue;
      const x = e.X(Math.floor(f.at / ms) * ms), y = e.Y(f.fill * tick) + f.side * (z + 2);
      if (x < 0 || Number.isNaN(y)) continue;
      ctx.fillStyle = f.color ?? rgba(f.side > 0 ? P.buy : P.sell); ctx.strokeStyle = P.bg.slice(0, 7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, y - f.side * z); ctx.lineTo(x - z, y + f.side * z * 0.85); ctx.lineTo(x + z, y + f.side * z * 0.85); ctx.closePath(); ctx.stroke(); ctx.fill();
    }
  }

  use(id) {
    this.cancel();
    this.tool = id;
    if (id) { this.pick(null); mode.hidden = false; }
    this.stage.classList.toggle('drawing', !!id);
    this.cursor.setAttribute('aria-pressed', String(!id));
    for (const { main, name, ids } of this.toolBtns) {
      const face = ids.includes(id) ? id : mode.last[name] ?? ids[0];
      main.replaceChildren(svg(TOOLS[face].icon)); main.title = name; main.setAttribute('aria-label', `${name}: ${TOOLS[face].name}`);
      main.setAttribute('aria-pressed', String(ids.includes(id)));
    }
    for (const b of this.tools.querySelectorAll('[aria-label="Hide all drawings"]')) b.setAttribute('aria-pressed', String(mode.hidden));
  }
  cancel() { this.making = null; }
  remember() { this.past.push(pack(this.drawings)); if (this.past.length > 60) this.past.shift(); this.future = []; }
  step(from, to) {
    if (!from.length) return;
    to.push(pack(this.drawings));
    this.drawings = JSON.parse(from.pop());
    this.pick(null);
    this.save();
  }
  save() { store.save(this.symbol, this.drawings); }

  point(e, free) {
    const b = this.ink.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, env = this.env();
    let t = env.T(x), p = env.PR(y);
    if (!free) {
      const bar = env.bar(x);
      if (Math.abs(env.X(bar.t) - x) < 20 || x < env.X(bar.t)) t = Math.round(t / env.iv) * env.iv;
      if (mode.magnet !== (e.metaKey || e.ctrlKey)) { const best = ['o', 'h', 'l', 'c'].map((k) => bar[k]).sort((m, n) => Math.abs(env.Y(m) - y) - Math.abs(env.Y(n) - y))[0]; if (Math.abs(env.Y(best) - y) < 40) p = best; }
    }
    if (!free && p !== null) p = Math.round(p / this.tick()) * this.tick();
    return { x, y, t, p, env, inside: x >= 0 && y >= 0 && x <= b.width && y <= b.height };
  }
  find(at, slack, any = false) {
    if (mode.hidden || (mode.locked && !any)) return null;
    const pick = this.picked;
    if (pick && !pick.lock && TOOLS[pick.tool].n) { const i = pick.pts.findIndex((p) => Math.hypot(at.env.X(p.t) - at.x, at.env.Y(p.p) - at.y) < slack + 4); if (i >= 0) return { d: pick, i }; }
    const d = this.drawings.findLast((x) => touches(x, at, at.env, slack));
    return d ? { d, i: d.lock || !TOOLS[d.tool].n ? -1 : d.pts.findIndex((p) => Math.hypot(at.env.X(p.t) - at.x, at.env.Y(p.p) - at.y) < slack + 4) } : null;
  }

  /** Listens above the chart, so a drawing can be grabbed and everything else still pans and zooms. */
  pointer() {
    const s = this.stage, own = (e) => !e.target.closest('.tv-bar, .tv-row');
    let down = null, grabbed = false;
    const swallow = (e) => { if (grabbed && own(e)) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } };
    for (const t of ['mousedown', 'touchstart']) s.addEventListener(t, swallow, { capture: true, passive: false });
    s.addEventListener('pointerdown', (e) => {
      grabbed = false;
      clearTimeout(this.hold);
      const row = e.target.closest('.tv-row');
      if (row && !e.target.closest('button')) { this.pick(null); this.sel = row.dataset.key; }
      if (e.pointerType === 'touch' && !e.target.closest('.tv-bar, button') && !this.tool && this.bars) this.hold = setTimeout(() => { this.drag = null; this.held = Date.now(); this.context(e); }, 550); // a long press is the right click of a phone
      if (e.button || (MAC && e.ctrlKey) || !own(e) || !this.bars) return;
      const at = this.point(e);
      if (!at.inside) { const t = this.target(e); this.pick(null); this.sel = t.kind === 'ind' ? t.key : null; return; }
      document.activeElement?.closest?.('.tv-bar')?.contains(document.activeElement) && document.activeElement.blur();
      if (this.tool) {
        grabbed = true; down = { x: e.clientX, y: e.clientY }; s.setPointerCapture(e.pointerId);
        this.place(at, e);
        return;
      }
      const hit = this.find(at, e.pointerType === 'touch' ? 14 : 6);
      this.pick(hit?.d ?? null);
      const under = hit ? {} : this.target(e);
      this.sel = under.kind === 'ind' ? under.key : under.kind === 'main' ? 'main' : null;
      if (!hit || hit.d.lock) return;
      grabbed = true; s.setPointerCapture(e.pointerId);
      const free = this.point(e, true);
      this.drag = { ...hit, from: free, orig: hit.d.pts.map((p) => ({ x: at.env.X(p.t), y: at.env.Y(p.p) })), before: pack(this.drawings), moved: false };
    }, true);
    s.addEventListener('pointermove', (e) => {
      if (!this.bars) return;
      this.mouse = { clientX: e.clientX, clientY: e.clientY };
      if (this.hold && Math.hypot(e.movementX, e.movementY) > 2) clearTimeout(this.hold);
      const at = this.point(e);
      if (this.drag) {
        const g = this.drag;
        g.moved ||= Math.hypot(at.x - g.from.x, at.y - g.from.y) > 3;
        if (!g.moved) return;
        if (g.i >= 0) {
          g.d.pts[g.i] = { t: at.t, p: at.p };
          if (TOOLS[g.d.tool].place) { const [a, b, c] = g.d.pts; if (g.i === 0) { c.t = a.t; } if (g.i === 2) a.t = c.t; if (b.t <= a.t) b.t = a.t + at.env.iv; }
        } else {
          const snap = at.env.iv, dt = Math.round((at.env.T(g.orig[0].x + at.x - g.from.x) - at.env.T(g.orig[0].x)) / snap) * snap, times = g.t ??= g.d.pts.map((p) => p.t);
          g.d.pts = g.orig.map((o, i) => ({ t: times[i] + dt, p: at.env.PR(o.y + at.y - g.from.y) }));
        }
        return;
      }
      if (this.making) {
        const m = this.making, n = TOOLS[m.tool].n;
        if (!n) { if (down) { const q = this.point(e, true), l = m.pts.at(-1); if (Math.hypot(q.env.X(l.t) - q.x, q.env.Y(l.p) - q.y) > 3 && m.pts.length < 1500) m.pts.push({ t: q.t, p: q.p }); } } else m.pts[m.pts.length - 1] = this.straight(m, at, e);
        return;
      }
      if (!this.tool && e.pointerType === 'mouse') { this.hover = own(e) && at.inside ? this.find(at, 6)?.d ?? null : null; s.classList.toggle('over', !!this.hover); }
    });
    const up = (e) => {
      clearTimeout(this.hold);
      if (this.drag) {
        if (this.drag.moved) { this.past.push(this.drag.before); this.future = []; this.save(); this.showBar(); }
        this.drag = null;
      } else if (this.making && down) {
        const t = TOOLS[this.making.tool];
        if (!t.n) this.finish();
        else if (t.n > 1 && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) this.place(this.point(e), e); // press, drag and let go works like two clicks
      }
      down = null;
    };
    s.addEventListener('pointerup', up);
    s.addEventListener('pointercancel', () => { clearTimeout(this.hold); if (this.drag) { this.drawings = JSON.parse(this.drag.before); this.drag = null; this.pick(null); } if (down) this.cancel(); down = null; });
    s.addEventListener('dblclick', (e) => {
      if (this.making && TOOLS[this.making.tool].n === 99) { this.making.pts = this.making.pts.filter((p, i, a) => !i || p.t !== a[i - 1].t || p.p !== a[i - 1].p); this.making.pts.push({}); this.finish(true); return; }
      if (this.making || this.tool || e.target.closest('.tv-bar, button')) return;
      const row = e.target.closest('.tv-row'), t = row ? { kind: row.dataset.key === 'main' ? 'main' : 'ind', key: row.dataset.key } : this.target(e);
      if (t.kind === 'drawing') this.edit(t.d); else if (t.kind === 'ind') openIndicator(t.key); else if (t.kind === 'main') openSettings('Symbol'); else if (t.kind === 'chart') openSettings('Canvas');
    });
    s.addEventListener('contextmenu', (e) => { e.preventDefault(); clearTimeout(this.hold); if (Date.now() - (this.held ?? 0) > 900) this.context(e); });
    s.addEventListener('pointerleave', () => { this.hover = null; });
  }
  // ---------- what is under the pointer, and its menu ----------
  target(e) {
    const row = e.target.closest?.('.tv-row');
    if (row) return row.dataset.key === 'main' ? { kind: 'main' } : { kind: 'ind', key: row.dataset.key };
    const b = this.el.getBoundingClientRect(), { x: left, w } = this.size(), x = e.clientX - b.left - left, y = e.clientY - b.top;
    if (y > b.height - this.api.timeScale().height()) return { kind: 'time' };
    if (x < 0 || x > w) return { kind: 'scale' };
    const at = this.point(e, true), hit = at.inside ? this.find(at, 7, true) : null;
    if (hit) return { kind: 'drawing', d: hit.d };
    const panes = this.api.panes().map((p) => p.getHTMLElement()?.getBoundingClientRect()), pane = Math.max(0, panes.findIndex((r) => r && e.clientY >= r.top && e.clientY <= r.bottom));
    if (pane) return { kind: 'ind', key: this.lines.find((l) => l.pane === pane)?.key };
    const env = at.env, i = this.bars.indexOf(env.bar(x)), near = (v, series) => { const p = (k) => (Number.isFinite(v[k]) ? { x: env.X(this.bars[k].t), y: series.priceToCoordinate(v[k]) } : null); return [[i - 1, i], [i, i + 1]].some(([a, c]) => { const m = p(a), n = p(c); return m && n && x >= m.x && x <= n.x && Math.abs(m.y + ((n.y - m.y) * (x - m.x)) / (n.x - m.x || 1) - y) < 6; }); };
    const line = this.lines.find((l) => !l.pane && !l.under && !indOf(l.key).hide && indOf(l.key).st[l.plot.k].on && l.now && near(l.now, l.series));
    if (line) return { kind: 'ind', key: line.key };
    const c = this.shown[i], flat = ['line', 'step', 'area', 'baseline'].includes(P.type);
    if (c && (flat ? near(this.shown.map((q) => q.c), this.main) : Math.abs(env.X(c.t) - x) < Math.max(4, env.step / 2) && y > env.Y(c.h) - 4 && y < env.Y(c.l) + 4)) return { kind: 'main' };
    return { kind: 'chart' };
  }

  context(e) {
    if (!this.bars) return;
    if (this.tool || this.making) { this.use(null); return; } // a right click puts the tool away first
    const t = this.target(e), at = this.point(e, true), x = e.clientX, y = e.clientY;
    this.pick(t.kind === 'drawing' ? t.d : null);
    this.sel = t.kind === 'ind' ? t.key : t.kind === 'main' ? 'main' : null;
    const copyPrice = (p) => ({ label: `Copy price ${this.fmt(p)}`, icon: ICON.copy, fn: () => navigator.clipboard?.writeText(this.fmt(p)).then(() => toast('Price copied'), () => toast('Your browser blocked copying.')) });
    const own = { label: 'Settings…', icon: ICON.gear };
    const typed = { label: 'Chart type', sub: TYPES.map(([v, label]) => ({ label, on: P.type === v, fn: () => setPref('type', v) })) };
    const looks = { label: 'Chart template', sub: [...templates.map((q) => ({ label: q.name, fn: () => applyTemplate(q.prefs) })), templates.length && '-', ...BUILT_IN.map(([label, look]) => ({ label, fn: () => applyTemplate(look, true) })), '-', { label: 'Save or delete…', fn: () => templatesAt(this.gear) }] };
    const n = this.drawings.length, on = P.inds;
    const menus = {
      chart: () => [
        { label: 'Reset chart view', key: `${ALT}R`, icon: ICON.reset, fn: () => this.reset() }, '-',
        at.inside && copyPrice(at.p), { label: 'Paste', key: `${CMD}V`, off: !mode.clip, fn: () => this.paste(e) },
        at.inside && { label: `Draw horizontal line at ${this.fmt(at.p)}`, key: `${ALT}H`, icon: TOOLS.hline.icon, fn: () => { this.remember(); const d = { tool: 'hline', pts: [{ t: at.t, p: at.p }], ...startLook('hline') }; this.drawings.push(d); this.save(); this.pick(d); } }, '-',
        { label: 'Add indicator…', icon: ICON.plus, fn: () => openIndicators() }, { label: 'Object list…', icon: ICON.list, fn: () => this.objects() },
        { label: 'Hide all drawings', on: mode.hidden, fn: () => this.hideAll() },
        { label: 'Lock all drawings', on: mode.locked, fn: () => this.tools.querySelector('[aria-label="Lock all drawings"]').click() },
        (n || on.length) && '-',
        n && { label: `Remove ${n} drawing${n > 1 ? 's' : ''}`, icon: ICON.bin, fn: () => this.removeAll() },
        on.length && { label: `Remove ${on.length} indicator${on.length > 1 ? 's' : ''}`, icon: ICON.bin, fn: () => { this.sel = null; setPref('inds', []); } }, '-',
        typed, looks, { ...own, fn: () => openSettings('Canvas') },
      ],
      main: () => [{ ...own, fn: () => openSettings('Symbol') }, '-', typed, looks, at.inside && '-', at.inside && copyPrice(at.p)],
      ind: () => [{ ...own, fn: () => openIndicator(t.key) }, '-', { label: 'Clone', icon: ICON.copy, fn: () => { const i = indOf(t.key); if (!addInd(i.type, i)) toast('That is the most indicators one chart can hold. Remove one first.'); } }, { label: indOf(t.key).hide ? 'Show' : 'Hide', icon: ICON.eye, fn: () => setInd(t.key, { hide: !indOf(t.key).hide }) }, { label: 'Remove', key: 'Del', icon: ICON.bin, fn: () => this.removeInd(t.key) }],
      drawing: () => this.drawingMenu(t.d),
      scale: () => {
        const scale = this.api.priceScale(P.side), kind = (v, label) => ({ label, on: P.scale === v, fn: () => setPref('scale', v) });
        return [{ label: 'Reset price scale', icon: ICON.reset, fn: () => scale.applyOptions({ autoScale: true }) }, { label: 'Auto (fits data to screen)', on: scale.options().autoScale, fn: () => scale.applyOptions({ autoScale: !scale.options().autoScale }) }, { label: 'Invert scale', on: P.invert, fn: () => setPref('invert', !P.invert) }, '-',
          kind(0, 'Regular'), kind(2, 'Percent'), kind(3, 'Indexed to 100'), kind(1, 'Logarithmic'), '-',
          { label: P.side === 'right' ? 'Move scale to left' : 'Move scale to right', fn: () => setPref('side', P.side === 'right' ? 'left' : 'right') },
          { label: 'Labels and lines', sub: [{ label: 'Last price line', on: P.lastOn, fn: () => setPref('lastOn', !P.lastOn) }, { label: 'Countdown to bar close', on: P.countdown, fn: () => setPref('countdown', !P.countdown) }, { label: 'Your position', on: P.posOn, fn: () => setPref('posOn', !P.posOn) }] }, '-', { ...own, fn: () => openSettings('Scales and lines') }];
      },
      time: () => [{ label: 'Reset time scale', icon: ICON.reset, fn: () => this.api.timeScale().resetTimeScale() }, { label: 'Go to the latest bar', fn: () => this.api.timeScale().scrollToRealTime() }, '-', { ...own, fn: () => openSettings('Canvas') }],
    };
    contextMenu(x, y, menus[t.kind]());
  }
  drawingMenu(d) {
    const i = this.drawings.indexOf(d), last = this.drawings.length - 1;
    const order = (to) => () => { this.remember(); this.drawings.splice(this.drawings.indexOf(d), 1); this.drawings.splice(to, 0, d); this.save(); };
    return [
      { label: 'Visual order', off: !last, sub: [{ label: 'Bring to front', off: i === last, fn: order(last) }, { label: 'Send to back', off: !i, fn: order(0) }, { label: 'Bring forward', off: i === last, fn: order(i + 1) }, { label: 'Send backward', off: !i, fn: order(i - 1) }] }, '-',
      { label: 'Clone', icon: ICON.copy, fn: () => { this.picked = d; this.copy(); } }, { label: 'Copy', key: `${CMD}C`, fn: () => this.clip(d) }, '-',
      { label: d.lock ? 'Unlock' : 'Lock', icon: ICON.lock, fn: () => { this.change(d, { lock: !d.lock }); this.pick(d); } }, { label: 'Hide', icon: ICON.eye, fn: () => { this.change(d, { hidden: true }); this.pick(null); toast('Hidden. Show it again from the object list.'); } }, '-',
      { label: 'Remove', key: 'Del', icon: ICON.bin, fn: () => { this.picked = d; this.drop(); } }, '-', { label: 'Settings…', icon: ICON.gear, fn: () => this.edit(d) },
    ];
  }
  change(d, o) { this.remember(); Object.assign(d, o); this.save(); }
  edit(d, tab) {
    const before = pack(this.drawings);
    this.pick(d); this.bar.hidden = true;
    openDrawing(d, this, tab, (ok) => {
      if (ok && before !== pack(this.drawings)) { this.past.push(before); this.future = []; this.keep(d); }
      this.save();
      if (!this.dead) this.showBar();
    });
  }
  keep(d) { keepLook(d.tool, lookOf(d)); }
  hideAll() { mode.hidden = !mode.hidden; this.pick(null); this.tools.querySelector('[aria-label="Hide all drawings"]').setAttribute('aria-pressed', String(mode.hidden)); }
  removeAll() { if (!this.drawings.length) return; this.remember(); this.drawings = []; this.pick(null); this.save(); toast('Drawings removed. Undo brings them back.'); }

  /** Everything on the chart in one list, so hidden things can be found again. */
  objects() {
    const act = (icon, label, fn, on) => h('button', { type: 'button', class: 'tv-btn', 'aria-label': label, title: label, 'aria-pressed': String(!!on), onclick: fn }, svg(ICON[icon]));
    openDialog({ title: 'Object list', tabs: { Objects: (redraw) => {
      const go = (fn) => () => { fn(); redraw(); };
      const rows = [...this.drawings].reverse().map((d) => h('div', { class: `obj${d.hidden ? ' off' : ''}` }, svg(TOOLS[d.tool].icon), h('button', { type: 'button', class: 'obj-n', onclick: go(() => this.pick(d)) }, d.text ? `${TOOLS[d.tool].name}: ${d.text}` : TOOLS[d.tool].name),
        act('eye', d.hidden ? 'Show' : 'Hide', go(() => this.change(d, { hidden: !d.hidden })), d.hidden), act('lock', d.lock ? 'Unlock' : 'Lock', go(() => this.change(d, { lock: !d.lock })), d.lock), act('gear', 'Settings', () => this.edit(d)), act('bin', 'Remove', go(() => { this.picked = d; this.drop(); }))));
      const inds = P.inds.map((i) => h('div', { class: `obj${i.hide ? ' off' : ''}` }, svg('M3 20 10 12l5 5L25 6'), h('button', { type: 'button', class: 'obj-n', onclick: () => openIndicator(i.id) }, `${indName(i)} ${indTitle(i).slice(LIB[i.type].short.length)}`),
        act('eye', i.hide ? 'Show' : 'Hide', go(() => setInd(i.id, { hide: !i.hide })), i.hide), act('gear', 'Settings', () => openIndicator(i.id)), act('bin', 'Remove', go(() => this.removeInd(i.id)))));
      return rows.length || inds.length ? [...inds, ...rows] : [h('p', { class: 'mute' }, 'Nothing here yet. Drawings and indicators you add show up in this list.')];
    } } });
  }

  clip(d) { const e = this.env(), o = d.pts[0]; mode.clip = { d: structuredClone(lookOf(d)), tool: d.tool, text: d.text, px: d.pts.map((p) => ({ x: e.X(p.t) - e.X(o.t), y: e.Y(p.p) - e.Y(o.p) })) }; toast('Drawing copied'); }
  /** Puts the copied drawing where the pointer is. Works on another market too. */
  paste(e) {
    if (!mode.clip || !e) return;
    const at = this.point(e, true), c = mode.clip, snap = (t) => (TOOLS[c.tool].n ? Math.round(t / at.env.iv) * at.env.iv : t);
    const d = { tool: c.tool, text: c.text, ...structuredClone(c.d), pts: c.px.map((q) => ({ t: snap(at.env.T(at.x + q.x)), p: Math.round(at.env.PR(at.y + q.y) / this.tick()) * this.tick() })) };
    this.remember(); this.drawings.push(d); this.save(); this.pick(d);
  }

  /** Shift keeps a line level. */
  straight(m, at, e) { const a = m.pts.at(-2); return e.shiftKey && a ? { t: at.t, p: a.p } : { t: at.t, p: at.p }; }

  place(at, e) {
    const t = TOOLS[this.tool], p = { t: at.t, p: at.p };
    if (!this.making) {
      this.making = { tool: this.tool, pts: [p], ...startLook(this.tool) };
      if (t.place) { this.making.pts = t.place(p, at.env); return this.finish(); }
      if (!t.n) return;
      if (t.n === 1) return this.finish();
      this.making.pts.push({ ...p });
      return;
    }
    const m = this.making, was = m.pts.at(-2);
    if (t.n < 99 && was && Math.hypot(at.env.X(was.t) - at.x, at.env.Y(was.p) - at.y) < 3) return; // the second half of a double click
    m.pts[m.pts.length - 1] = this.straight(m, at, e);
    if (m.pts.length >= t.n) return this.finish();
    m.pts.push({ ...m.pts.at(-1) });
  }
  finish(loose) {
    const d = this.making, t = TOOLS[d.tool];
    this.making = null;
    if (loose) d.pts.pop();
    if (t.n !== 1 && d.pts.length < 2) return;
    this.remember();
    this.drawings.push(d);
    this.save();
    if (!mode.keep) this.use(null);
    if (!mode.keep || t.text) { this.pick(d); if (t.text) setTimeout(() => this.bar.querySelector('input[type=text]')?.focus()); }
  }

  pick(d) { this.picked = d; this.hover = null; if (d) this.sel = null; this.showBar(); }
  /** The little bar for the drawing you selected. */
  showBar() {
    const d = this.picked;
    closePopup();
    this.undoBtn.disabled = !this.past.length; this.redoBtn.disabled = !this.future.length;
    this.bar.hidden = !d;
    if (!d) return;
    const t = TOOLS[d.tool], set = (k) => (v) => { this.remember(); d[k] = v; this.save(); this.keep(d); this.undoBtn.disabled = false; };
    const pick = (k, label, opts) => { const s = h('select', { 'aria-label': label, title: label, onchange: () => set(k)(Number(s.value)) }, opts.map(([v, n]) => h('option', { value: v }, n))); s.value = d[k]; return s; };
    const words = t.text && h('input', { type: 'text', maxlength: 200, placeholder: 'Type your text', 'aria-label': 'Text', value: d.text ?? '', onfocus: () => this.remember(), oninput: () => { d.text = words.value; this.save(); }, onkeydown: (e) => { if (e.key === 'Enter') { words.blur(); this.pick(null); } } });
    const more = h('button', { type: 'button', class: 'tv-btn', 'aria-label': 'More', title: 'More', 'aria-haspopup': 'true', onclick: () => { const b = more.getBoundingClientRect(); contextMenu(b.left, b.bottom + 6, this.drawingMenu(d)); } }, svg(ICON.dots));
    const lock = h('button', { type: 'button', class: 'tv-btn', 'aria-label': 'Lock this drawing', title: 'Lock', 'aria-pressed': String(!!d.lock), onclick: () => { set('lock')(!d.lock); lock.setAttribute('aria-pressed', String(d.lock)); } }, svg(ICON.lock));
    const plain = !t.place;
    this.bar.replaceChildren(...[words,
      plain && swatch('Line colour', d.color, (c) => { set('color')(c); }, false), plain && !t.text && swatch('Fill colour', d.fill, set('fill'), false),
      plain && !t.text && pick('width', 'Width', [1, 2, 3, 4, 6].map((n) => [n, `${n}px`])), plain && !t.text && pick('style', 'Style', [[0, 'Solid'], [1, 'Dotted'], [2, 'Dashed']]), t.text && pick('size', 'Text size', [...new Set([10, 12, 14, 18, 24, 32, 48, d.size])].sort((a, b) => a - b).map((n) => [n, `${n}`])),
      h('button', { type: 'button', class: 'tv-btn', 'aria-label': 'Settings of this drawing', title: 'Settings', onclick: () => this.edit(d) }, svg(ICON.gear)), lock,
      h('button', { type: 'button', class: 'tv-btn', 'aria-label': 'Delete this drawing', title: 'Delete', onclick: () => this.drop() }, svg(ICON.bin)), more].filter(Boolean));
  }
  copy() {
    const d = structuredClone(this.picked), e = this.env();
    delete d.lock; delete d.box;
    d.pts = d.pts.map((p) => ({ t: p.t + 3 * e.iv, p: e.PR(e.Y(p.p) + 18) }));
    this.remember(); this.drawings.push(d); this.save(); this.pick(d);
  }
  drop() { this.remember(); this.drawings = this.drawings.filter((x) => x !== this.picked); this.pick(null); this.save(); }

  onKey(e) {
    if (!this.root.offsetParent || e.target.closest?.('input, select, textarea, dialog, .tvd, .pop')) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) this.step(this.future, this.past); else this.step(this.past, this.future); } else if (mod && e.code === 'KeyC' && this.picked && !String(getSelection())) { e.preventDefault(); this.clip(this.picked); } else if (mod && e.code === 'KeyV' && mode.clip && this.mouse) { e.preventDefault(); this.paste(this.mouse); } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel && this.sel !== 'main') { e.preventDefault(); this.removeInd(this.sel); } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.picked && !this.picked.lock) { e.preventDefault(); this.drop(); } else if (e.key === 'Enter' && this.making && TOOLS[this.making.tool].n === 99) { e.preventDefault(); this.finish(true); } else if (e.key === 'Escape') { if (this.making) this.cancel(); else if (this.tool) this.use(null); else { this.pick(null); this.sel = null; } } else if (e.altKey && !mod) {
      const id = { KeyT: 'trend', KeyH: 'hline', KeyJ: 'hray', KeyV: 'vline', KeyC: 'cross', KeyF: 'fib' }[e.code];
      if (id) { e.preventDefault(); this.use(id); } else if (e.code === 'KeyR') { e.preventDefault(); this.reset(); }
    }
  }
}

function heikin(list) {
  const out = [];
  for (const b of list) {
    const c = (b.o + b.h + b.l + b.c) / 4, p = out.at(-1), o = p ? (p.o + p.c) / 2 : (b.o + b.c) / 2;
    out.push({ t: b.t, o, c, h: Math.max(b.h, o, c), l: Math.min(b.l, o, c) });
  }
  return out;
}

/** Paints what a line can't: the area between two lines, and lines that stop and start again. Sits behind the bars. */
class Shade {
  constructor(api, id, lines) { Object.assign(this, { api, id, lines }); this.views = [{ zOrder: () => 'bottom', renderer: () => ({ draw: (to) => to.useMediaCoordinateSpace(({ context, mediaSize }) => this.draw(context, mediaSize.width)) }) }]; }
  paneViews() { return this.views; }
  draw(ctx, width) {
    const ind = indOf(this.id), ts = this.api.timeScale(), of = (k) => this.lines.find((l) => l.plot.k === k);
    if (!ind || ind.hide || !this.lines[0].now) return;
    const d = LIB[ind.type], from = Math.max(0, Math.floor(ts.coordinateToLogical(0) ?? 0) - 1), to = Math.ceil(ts.coordinateToLogical(width) ?? 0) + 1;
    const X = (i) => ts.logicalToCoordinate(i), Y = (l, v) => l.series.priceToCoordinate(v);
    if (d.fill && ind.fill) {
      const a = of(d.fill[0]), b = of(d.fill[1]);
      for (let i = from; i < to; i++) {
        const q = [a.now[i], a.now[i + 1], b.now[i + 1], b.now[i]];
        if (q.some((v) => v === null || v === undefined)) continue;
        const x0 = X(i), x1 = X(i + 1);
        ctx.fillStyle = rgba(ind.st[d.fill[q[1] >= q[2] ? 0 : 1]].color.slice(0, 7), d.fill[2]);
        ctx.beginPath(); ctx.moveTo(x0, Y(a, q[0])); ctx.lineTo(x1, Y(a, q[1])); ctx.lineTo(x1, Y(b, q[2])); ctx.lineTo(x0, Y(b, q[3])); ctx.fill();
      }
    }
    for (const l of this.lines) {
      const st = ind.st[l.plot.k];
      if (l.plot.kind !== 'trend' || !st.on) continue;
      ctx.strokeStyle = rgba(st.color); ctx.lineWidth = st.width; ctx.lineJoin = 'round'; ctx.beginPath();
      for (let i = from, pen = false; i <= to; i++) { const v = l.now[i]; if (v === null || v === undefined) { pen = false; continue; } const y = Y(l, v); if (pen) ctx.lineTo(X(i), y); else ctx.moveTo(X(i), y); pen = true; }
      ctx.stroke();
    }
  }
}
