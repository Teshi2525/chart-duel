import { P, rgba } from './prefs.js';

/* Every drawing is a few anchor points (time in ms, price). A tool turns the anchors into simple shapes,
   and the same shapes are used for painting and for finding what is under the pointer. */
const line = (a, b, o = {}) => ({ k: 'line', a, b, ...o });
const poly = (pts, o = {}) => ({ k: 'poly', pts, ...o });
const text = (at, s, o = {}) => ({ k: 'text', at, s, ...o });
const mix = (a, b, f) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
const add = (a, dx, dy) => ({ x: a.x + dx, y: a.y + dy });
const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
const box = (a, b) => [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
const ring = (c, rx, ry, from = 0, to = 2 * Math.PI, n = 72) => Array.from({ length: n + 1 }, (_, i) => { const a = from + ((to - from) * i) / n; return { x: c.x + Math.cos(a) * rx, y: c.y + Math.sin(a) * ry }; });
const head = (a, b, size) => { const t = Math.atan2(b.y - a.y, b.x - a.x); return [-0.45, 0.45].map((d) => line(b, { x: b.x - Math.cos(t + d) * size, y: b.y - Math.sin(t + d) * size }, { solid: true })); };
const levels = (o) => (o.fib ?? P.fib).filter((l) => l.on).sort((a, b) => a.v - b.v);
const span = (ms) => { const s = Math.round(Math.abs(ms) / 1000), m = Math.floor(s / 60); return m ? `${m}m ${s % 60}s` : `${s}s`; };
const signed = (n, e) => `${n < 0 ? '−' : ''}${e.fmt(Math.abs(n))}`;
const change = (D, e) => `${signed(D[1].p - D[0].p, e)} (${(((D[1].p - D[0].p) / D[0].p) * 100).toFixed(2)}%)`;
const bars = (D, e) => `${Math.round((D[1].t - D[0].t) / e.iv)} bars, ${span(D[1].t - D[0].t)}`;
const marks = (pts, names) => pts.map((p, i) => { const near = pts[i - 1] ?? pts[i + 1]; return text(add(p, 0, near && p.y <= near.y ? -14 : 14), names[i], { align: 'center', bold: true }); });
const zig = (names, extra) => (X) => [poly(X), ...marks(X, names), ...(extra && X.length > 2 ? extra(X) : [])];
const ratio = (X, a, b, c, d) => (X[d] ? [line(X[a], X[d], { dash: 2, thin: true }), text(mix(X[a], X[d], 0.5), Math.abs((X[d].y - X[c].y) / (X[b].y - X[c].y || 1)).toFixed(3), { align: 'center', tag: true })] : []);

function fibRows(y0, y1, p0, p1, x0, x1, e, o) {
  const rows = levels(o).map((l) => ({ ...l, y: y0 + (y1 - y0) * l.v, p: p0 + (p1 - p0) * l.v }));
  return rows.flatMap((r, i) => [
    ...(i ? [poly(box({ x: x0, y: rows[i - 1].y }, { x: x1, y: r.y }), { fill: rgba(r.color, (o.fibFill ?? P.fibFill) / 100), noLine: true, soft: true })] : []),
    line({ x: x0, y: r.y }, { x: x1, y: r.y }, { color: r.color }),
    text({ x: x0 - 6, y: r.y }, `${r.v} (${e.fmt(r.p)})`, { align: 'right', color: r.color, small: true }),
  ]);
}
function trade(dir) {
  return (X, D, e, o) => {
    const win = (o.profit ?? P.up).slice(0, 7), lose = (o.loss ?? P.down).slice(0, 7);
    if (X.length < 3) return [];
    const [entry, target, stop] = D, x0 = X[0].x, x1 = X[1].x, risk = Math.abs(entry.p - stop.p) || 1;
    const pct = (p) => `${((Math.abs(p - entry.p) / entry.p) * 100).toFixed(2)}%`;
    const mid = (x0 + x1) / 2;
    return [
      poly(box({ x: x0, y: X[0].y }, { x: x1, y: X[1].y }), { fill: rgba(win, o.opacity / 100), noLine: true }),
      poly(box({ x: x0, y: X[0].y }, { x: x1, y: X[2].y }), { fill: rgba(lose, o.opacity / 100), noLine: true }),
      line({ x: x0, y: X[0].y }, { x: x1, y: X[0].y }, { color: '#787b86', thin: true }),
      text({ x: mid, y: X[1].y - dir * 12 }, `Target ${e.fmt(Math.abs(target.p - entry.p))} (${pct(target.p)})`, { align: 'center', tag: win, small: true }),
      text({ x: mid, y: X[0].y }, `Risk/reward ${(Math.abs(target.p - entry.p) / risk).toFixed(2)}`, { align: 'center', tag: '#50535e', small: true }),
      text({ x: mid, y: X[2].y + dir * 12 }, `Stop ${e.fmt(Math.abs(entry.p - stop.p))} (${pct(stop.p)})`, { align: 'center', tag: lose, small: true }),
    ];
  };
}
const placeTrade = (dir) => (at, e) => [at, { t: at.t + 24 * e.iv, p: at.p + dir * e.range * 0.2 }, { t: at.t, p: at.p - dir * e.range * 0.1 }];

/** id: [name, anchors, shapes(pixels, data, env, options), icon, extras] */
const T = {
  // Lines
  trend: ['Trend line', 2, (X, D, e, o) => [line(...X, { left: o.extL, right: o.extR })], 'M6 22 22 6M4 22a2 2 0 1 0 4 0 2 2 0 0 0-4 0M20 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  ray: ['Ray', 2, (X) => [line(...X, { right: true })], 'M6 22 25 3M4 22a2 2 0 1 0 4 0 2 2 0 0 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  info: ['Info line', 2, (X, D, e) => [line(...X), text(add(X[1], 12, -14), `${change(D, e)}, ${bars(D, e)}`, { tag: '#50535e', small: true })], 'M5 23 17 11M17 4h8v8h-8zM21 7v2'],
  extended: ['Extended line', 2, (X) => [line(...X, { left: true, right: true })], 'M3 25 25 3M8 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0M16 10a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  angle: ['Trend angle', 2, (X) => { const a = Math.atan2(X[0].y - X[1].y, X[1].x - X[0].x); return [line(...X), line(X[0], add(X[0], 50, 0), { dash: 2, thin: true }), poly(ring(X[0], 34, 34, -a, 0, 20), { thin: true }), text(add(X[0], 56, 0), `${((a * 180) / Math.PI).toFixed(1)}°`, { small: true })]; }, 'M5 23 21 5M5 23h18M14 23a10 10 0 0 0-3-7'],
  hline: ['Horizontal line', 1, (X, D, e) => [line({ x: 0, y: X[0].y }, { x: e.w, y: X[0].y }), text({ x: e.w - 6, y: X[0].y - 9 }, e.fmt(D[0].p), { align: 'right', small: true })], 'M3 14h9M16 14h9M12 14a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  hray: ['Horizontal ray', 1, (X, D, e) => [line(X[0], { x: Math.max(e.w, X[0].x + 1), y: X[0].y }), text({ x: e.w - 6, y: X[0].y - 9 }, e.fmt(D[0].p), { align: 'right', small: true })], 'M8 14h17M4 14a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  vline: ['Vertical line', 1, (X, D, e) => [line({ x: X[0].x, y: 0 }, { x: X[0].x, y: e.h })], 'M14 3v9M14 16v9M12 14a2 2 0 1 0 4 0 2 2 0 0 0-4 0'],
  cross: ['Cross line', 1, (X, D, e) => [line({ x: 0, y: X[0].y }, { x: e.w, y: X[0].y }), line({ x: X[0].x, y: 0 }, { x: X[0].x, y: e.h })], 'M3 14h22M14 3v22'],
  channel: ['Parallel channel', 3, (X) => { if (!X[2]) return [line(X[0], X[1])]; const k = (X[1].y - X[0].y) / (X[1].x - X[0].x || 1), d = X[2].y - (X[0].y + k * (X[2].x - X[0].x)), c = add(X[0], 0, d), f = add(X[1], 0, d); return [poly([X[0], X[1], f, c], { fill: true, noLine: true }), line(X[0], X[1]), line(c, f), line(mix(X[0], c, 0.5), mix(X[1], f, 0.5), { dash: 2, thin: true })]; }, 'M4 18 18 4M10 24 24 10'],
  regression: ['Regression trend', 2, (X, D, e) => {
    const list = e.bars.filter((b) => b.t >= Math.min(D[0].t, D[1].t) && b.t <= Math.max(D[0].t, D[1].t)), n = list.length;
    if (n < 2) return [line(...X)];
    const mx = (n - 1) / 2, my = list.reduce((s, b) => s + b.c, 0) / n;
    const k = list.reduce((s, b, i) => s + (i - mx) * (b.c - my), 0) / list.reduce((s, _, i) => s + (i - mx) ** 2, 0);
    const at = (i) => my + k * (i - mx), dev = 2 * Math.sqrt(list.reduce((s, b, i) => s + (b.c - at(i)) ** 2, 0) / n);
    const row = (d) => [{ x: e.X(list[0].t), y: e.Y(at(0) + d) }, { x: e.X(list[n - 1].t), y: e.Y(at(n - 1) + d) }], [u, m, l] = [dev, 0, -dev].map(row);
    return [poly([u[0], u[1], m[1], m[0]], { fill: rgba(P.up, 0.12), noLine: true }), poly([m[0], m[1], l[1], l[0]], { fill: rgba(P.down, 0.12), noLine: true }), line(...u), line(...m, { dash: 2 }), line(...l)];
  }, 'M4 19 24 9M4 13 24 3M4 25 24 15'],
  // Fibonacci and Gann
  fib: ['Fib retracement', 2, (X, D, e, o) => [line(...X, { dash: 2, thin: true, color: '#787b86' }), ...fibRows(X[1].y, X[0].y, D[1].p, D[0].p, Math.min(X[0].x, X[1].x), Math.max(X[0].x, X[1].x), e, o)], 'M4 6h20M4 12h20M4 17h20M4 23h20'],
  fibext: ['Fib extension', 3, (X, D, e, o) => [poly(X, { dash: 2, thin: true, color: '#787b86' }), ...(X[2] ? fibRows(X[2].y, X[2].y + X[1].y - X[0].y, D[2].p, D[2].p + D[1].p - D[0].p, Math.min(X[1].x, X[2].x), Math.max(X[1].x, X[2].x) + 60, e, o) : [])], 'M4 24 10 12l5 6M15 18h10M15 12h10M15 5h10'],
  fibchannel: ['Fib channel', 3, (X, D, e, o) => (X[2] ? levels(o).flatMap((l) => { const d = (X[2].y - X[0].y) * l.v; return [line(add(X[0], 0, d), add(X[1], 0, d), { color: l.color }), text(add(X[0], -6, d), String(l.v), { align: 'right', color: l.color, small: true })]; }) : [line(...X)]), 'M4 14 16 3M4 20 22 5M4 25 25 9'],
  fibtime: ['Fib time zone', 2, (X, D, e) => [0, 1, 2, 3, 5, 8, 13, 21, 34].flatMap((n) => { const x = X[0].x + (X[1].x - X[0].x) * n; return [line({ x, y: 0 }, { x, y: e.h }, { thin: true }), text({ x: x + 4, y: e.h - 10 }, String(n), { small: true })]; }), 'M5 4v20M9 4v20M15 4v20M24 4v20'],
  fibfan: ['Fib fan', 2, (X, D, e, o) => levels(o).map((l) => line(X[0], { x: X[1].x, y: X[0].y + (X[1].y - X[0].y) * l.v }, { right: true, color: l.color })), 'M4 24 24 4M4 24 24 11M4 24 24 18'],
  fibcircles: ['Fib circles', 2, (X, D, e, o) => [line(...X, { dash: 2, thin: true }), ...levels(o).filter((l) => l.v > 0).map((l) => poly(ring(X[0], dist(...X) * l.v, dist(...X) * l.v), { color: l.color }))], 'M14 14m-10 0a10 10 0 1 0 20 0 10 10 0 1 0-20 0M14 14m-5 0a5 5 0 1 0 10 0 5 5 0 1 0-10 0'],
  pitchfork: ['Pitchfork', 3, (X) => { if (!X[2]) return [line(...X)]; const m = mix(X[1], X[2], 0.5), dx = m.x - X[0].x, dy = m.y - X[0].y; return [line(X[0], m, { right: true }), line(X[1], X[2], { thin: true }), ...[X[1], X[2]].map((p) => line(p, add(p, dx, dy), { right: true })), ...[mix(m, X[1], 0.5), mix(m, X[2], 0.5)].map((p) => line(p, add(p, dx, dy), { right: true, thin: true, dash: 2 }))]; }, 'M4 24 24 4M8 12 16 4M16 20 24 12M8 12l8 8'],
  gannbox: ['Gann box', 2, (X) => [poly(box(...X), { close: true, fill: true }), ...[0.25, 0.382, 0.5, 0.618, 0.75].flatMap((f) => { const m = mix(...X, f); return [line({ x: X[0].x, y: m.y }, { x: X[1].x, y: m.y }, { thin: true }), line({ x: m.x, y: X[0].y }, { x: m.x, y: X[1].y }, { thin: true })]; }), line(...X, { thin: true })], 'M4 4h20v20H4zM4 14h20M14 4v20M4 24 24 4'],
  gannfan: ['Gann fan', 2, (X) => [[1, 8], [1, 4], [1, 3], [1, 2], [1, 1], [2, 1], [3, 1], [4, 1], [8, 1]].map(([a, b]) => { const dx = X[1].x - X[0].x, dy = X[1].y - X[0].y, r = a / b; return line(X[0], add(X[0], r > 1 ? dx / r : dx, r > 1 ? dy : dy * r), { right: true, thin: r !== 1 }); }), 'M4 24 24 4M4 24 24 14M4 24 14 4M4 24h20'],
  // Patterns
  xabcd: ['XABCD pattern', 5, zig(['X', 'A', 'B', 'C', 'D'], (X) => [poly([X[0], X[1], X[2]], { fill: true, noLine: true }), ...(X[4] ? [poly([X[2], X[3], X[4]], { fill: true, noLine: true })] : []), ...ratio(X, 0, 0, 1, 2), ...ratio(X, 1, 1, 2, 3), ...ratio(X, 2, 2, 3, 4)]), 'M4 22 9 6l5 9 5-7 5 15'],
  abcd: ['ABCD pattern', 4, zig(['A', 'B', 'C', 'D'], (X) => [...ratio(X, 0, 0, 1, 2), ...ratio(X, 1, 1, 2, 3)]), 'M4 22 11 7l6 9 7-12'],
  triangle5: ['Triangle pattern', 4, zig(['A', 'B', 'C', 'D'], (X) => (X[3] ? [line(X[0], X[2], { right: true, dash: 2 }), line(X[1], X[3], { right: true, dash: 2 })] : [])), 'M4 4 24 13M4 24 24 15M4 4l4 18 5-14 4 10'],
  drives: ['Three drives', 7, zig(['', '1', 'A', '2', 'B', '3', '']), 'M3 24 8 15l3 5 5-10 3 5 6-11'],
  shoulders: ['Head and shoulders', 7, zig(['', 'Left shoulder', '', 'Head', '', 'Right shoulder', ''], (X) => (X[4] ? [line(X[2], X[4], { left: true, right: true, dash: 2, thin: true })] : [])), 'M3 22 7 13l3 6 4-14 4 14 3-6 4 9'],
  elliott: ['Elliott impulse (1-5)', 6, zig(['0', '1', '2', '3', '4', '5']), 'M3 24 8 15l3 5 6-13 3 6 5-9'],
  correction: ['Elliott correction (ABC)', 4, zig(['0', 'A', 'B', 'C']), 'M4 5 11 18l5-8 8 14'],
  // Forecasting and measuring
  long: ['Long position', 1, trade(1), 'M4 4h20v12H4zM4 20h20M14 13V7M11 10l3-3 3 3', { place: placeTrade(1), anchors: 3 }],
  short: ['Short position', 1, trade(-1), 'M4 12h20v12H4zM4 8h20M14 15v6M11 18l3 3 3-3', { place: placeTrade(-1), anchors: 3 }],
  prange: ['Price range', 2, (X, D, e) => { const x = (X[0].x + X[1].x) / 2; return [poly(box(...X), { fill: true, noLine: true }), line({ x: X[0].x, y: X[0].y }, { x: X[1].x, y: X[0].y }), line({ x: X[0].x, y: X[1].y }, { x: X[1].x, y: X[1].y }), line({ x, y: X[0].y }, { x, y: X[1].y }), ...head({ x, y: X[0].y }, { x, y: X[1].y }, 8), text({ x, y: X[1].y + (X[1].y < X[0].y ? -14 : 14) }, change(D, e), { align: 'center', tag: '#50535e', small: true })]; }, 'M5 4h18M5 24h18M14 7v14M11 10l3-3 3 3'],
  trange: ['Date range', 2, (X, D, e) => { const y = (X[0].y + X[1].y) / 2; return [poly(box(...X), { fill: true, noLine: true }), line(X[0], { x: X[0].x, y: X[1].y }), line({ x: X[1].x, y: X[0].y }, X[1]), line({ x: X[0].x, y }, { x: X[1].x, y }), ...head({ x: X[0].x, y }, { x: X[1].x, y }, 8), text({ x: (X[0].x + X[1].x) / 2, y: Math.max(X[0].y, X[1].y) + 14 }, bars(D, e), { align: 'center', tag: '#50535e', small: true })]; }, 'M4 5v18M24 5v18M7 14h14M18 11l3 3-3 3'],
  measure: ['Date and price range', 2, (X, D, e) => { const c = D[1].p >= D[0].p ? P.toolColor : P.down, m = mix(...X, 0.5); return [poly(box(...X), { fill: rgba(c, 0.2), noLine: true }), line({ x: m.x, y: X[0].y }, { x: m.x, y: X[1].y }, { color: c }), ...head({ x: m.x, y: X[0].y }, { x: m.x, y: X[1].y }, 8), line({ x: X[0].x, y: m.y }, { x: X[1].x, y: m.y }, { color: c }), ...head({ x: X[0].x, y: m.y }, { x: X[1].x, y: m.y }, 8), text({ x: m.x, y: X[1].y + (X[1].y < X[0].y ? -16 : 16) }, `${change(D, e)}, ${bars(D, e)}`, { align: 'center', tag: c, small: true })]; }, 'M4 20 20 4l4 4L8 24zM9 15l2 2M13 11l3 3M17 7l2 2'],
  // Brushes and shapes
  brush: ['Brush', 0, (X) => [poly(X, { smooth: true })], 'M5 23c5 1 7-1 7-4l10-13c1-2 0-3-2-2L9 15c-4 0-3 5-4 8z'],
  marker: ['Highlighter', 0, (X) => [poly(X, { smooth: true, wide: true })], 'M8 17 19 5l4 4-11 11H8zM4 25h20'],
  arrow: ['Arrow', 2, (X) => [line(...X), ...head(...X, 14)], 'M5 23 23 5M13 5h10v10'],
  up: ['Arrow up', 1, (X) => [poly([[0, 0], [11, 13], [5, 13], [5, 26], [-5, 26], [-5, 13], [-11, 13]].map(([x, y]) => add(X[0], x, y)), { close: true, fill: 1 })], 'M14 4l8 9h-4v11h-8V13H6z', { color: () => P.up }],
  down: ['Arrow down', 1, (X) => [poly([[0, 0], [11, -13], [5, -13], [5, -26], [-5, -26], [-5, -13], [-11, -13]].map(([x, y]) => add(X[0], x, y)), { close: true, fill: 1 })], 'M14 24l8-9h-4V4h-8v11H6z', { color: () => P.down }],
  rect: ['Rectangle', 2, (X) => [poly(box(...X), { close: true, fill: true })], 'M4 7h20v14H4z'],
  ellipse: ['Ellipse', 2, (X) => [poly(ring(mix(...X, 0.5), Math.abs(X[1].x - X[0].x) / 2, Math.abs(X[1].y - X[0].y) / 2), { close: true, fill: true })], 'M4 14a10 7 0 1 0 20 0 10 7 0 1 0-20 0'],
  circle: ['Circle', 2, (X) => [poly(ring(X[0], dist(...X), dist(...X)), { close: true, fill: true })], 'M4 14a10 10 0 1 0 20 0 10 10 0 1 0-20 0'],
  triangle: ['Triangle', 3, (X) => [poly(X, { close: X.length > 2, fill: X.length > 2 })], 'M14 5 25 23H3z'],
  path: ['Path', 99, (X) => [poly(X), ...(X.length > 1 ? head(X.at(-2), X.at(-1), 12) : [])], 'M4 22 11 9l6 9 7-13'],
  curve: ['Curve', 3, (X) => [X[2] ? poly(Array.from({ length: 41 }, (_, i) => { const t = i / 40, c = { x: 2 * X[2].x - (X[0].x + X[1].x) / 2, y: 2 * X[2].y - (X[0].y + X[1].y) / 2 }; return { x: (1 - t) ** 2 * X[0].x + 2 * t * (1 - t) * c.x + t * t * X[1].x, y: (1 - t) ** 2 * X[0].y + 2 * t * (1 - t) * c.y + t * t * X[1].y }; })) : line(...X)], 'M4 22C6 2 22 2 24 22'],
  // Text
  text: ['Text', 1, (X, D, e, o) => [text(X[0], o.text || 'Text', { size: o.size, own: true })], 'M6 8V5h16v3M14 5v18M11 23h6', { text: true }],
  note: ['Callout', 2, (X, D, e, o) => [line(X[0], X[1]), text(X[1], o.text || 'Note', { size: o.size, own: true, tag: o.color, align: 'center' })], 'M4 5h20v13H13l-6 6v-6H4z', { text: true }],
  plabel: ['Price label', 1, (X, D, e) => [line(X[0], add(X[0], 16, -16)), text(add(X[0], 20, -22), e.fmt(D[0].p), { tag: 'self' })], 'M9 5h16v10H9zM9 15l-5 8'],
  flag: ['Flag', 1, (X) => [line(X[0], add(X[0], 0, -30)), poly([add(X[0], 0, -30), add(X[0], 20, -24), add(X[0], 0, -17)], { close: true, fill: 1 })], 'M7 25V4l14 5-14 6'],
};
export const TOOLS = Object.fromEntries(Object.entries(T).map(([id, [name, n, draw, icon, extra]]) => [id, { id, name, n, draw, icon, anchors: n, ...extra }]));
/** Tools you can write a label on, like a line or a box. */
for (const id of ['trend', 'ray', 'extended', 'hline', 'hray', 'vline', 'arrow', 'rect', 'ellipse', 'circle', 'triangle']) TOOLS[id].label = true;
export const GROUPS = [
  ['Lines', ['trend', 'ray', 'info', 'extended', 'angle', 'hline', 'hray', 'vline', 'cross', 'channel', 'regression']],
  ['Fibonacci and Gann', ['fib', 'fibext', 'fibchannel', 'fibtime', 'fibfan', 'fibcircles', 'pitchfork', 'gannbox', 'gannfan']],
  ['Patterns', ['xabcd', 'abcd', 'triangle5', 'drives', 'shoulders', 'elliott', 'correction']],
  ['Forecast and measure', ['long', 'short', 'prange', 'trange', 'measure']],
  ['Brushes and shapes', ['brush', 'marker', 'arrow', 'up', 'down', 'rect', 'ellipse', 'circle', 'triangle', 'path', 'curve']],
  ['Text', ['text', 'note', 'plabel', 'flag']],
];

const FAR = 6000;
function ends({ a, b, left, right }) {
  const d = dist(a, b);
  if (!d || (!left && !right)) return [a, b];
  const ux = ((b.x - a.x) / d) * FAR, uy = ((b.y - a.y) / d) * FAR;
  return [left ? add(a, -ux, -uy) : a, right ? add(b, ux, uy) : b];
}
const DASH = { 0: [], 1: [2, 3], 2: [7, 5], 3: [12, 7], 4: [2, 8] };
export const dashOf = (s) => DASH[s] ?? [];
const onDark = (c) => (parseInt(c.slice(1, 3), 16) * 0.3 + parseInt(c.slice(3, 5), 16) * 0.59 + parseInt(c.slice(5, 7), 16) * 0.11 > 150 ? '#131722' : '#ffffff');

const shapesOf = (d, e) => {
  if (d.hidden) return [];
  const X = d.pts.map((p) => ({ x: e.X(p.t), y: e.Y(p.p) })), t = TOOLS[d.tool];
  if (!X.length || X.some((p) => !Number.isFinite(p.x + p.y)) || (t.n > 1 && t.n < 99 && X.length < 2)) return [];
  const out = t.draw(X, d.pts, e, d);
  if (t.label && d.text) {
    const area = ['rect', 'ellipse', 'triangle'].includes(d.tool), at = t.n === 1 ? (d.tool === 'vline' ? { x: X[0].x + 8, y: e.h / 2 } : { x: Math.max(X[0].x * (d.tool === 'hray'), 0) / 2 + e.w / 2, y: X[0].y }) : d.tool === 'circle' ? X[0] : { x: X.reduce((a, p) => a + p.x, 0) / X.length, y: X.reduce((a, p) => a + p.y, 0) / X.length };
    out.push(text(add(at, 0, area || d.tool === 'circle' || d.tool === 'vline' ? 0 : -d.size * 0.8), d.text, { fs: d.size, own: true, align: d.tool === 'vline' ? 'left' : 'center' }));
  }
  return out;
};

export function paint(ctx, d, e) {
  for (const s of shapesOf(d, e)) {
    const c = s.color ?? d.color;
    ctx.strokeStyle = rgba(c, s.wide ? 0.35 : 1); ctx.lineWidth = s.wide ? Math.max(12, d.width * 6) : s.thin ? 1 : d.width;
    ctx.lineCap = s.smooth ? 'round' : 'butt'; ctx.lineJoin = 'round';
    ctx.setLineDash(s.solid || s.smooth ? [] : dashOf(s.dash ?? d.style));
    if (s.k === 'line') {
      const [a, b] = ends(s);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    } else if (s.k === 'poly') {
      ctx.beginPath();
      s.pts.forEach((p, i) => {
        if (!i) ctx.moveTo(p.x, p.y);
        else if (s.smooth && i < s.pts.length - 1) { const m = mix(p, s.pts[i + 1], 0.5); ctx.quadraticCurveTo(p.x, p.y, m.x, m.y); } else ctx.lineTo(p.x, p.y);
      });
      if (s.close) ctx.closePath();
      if (s.fill) { ctx.fillStyle = typeof s.fill === 'string' ? s.fill : rgba(d.fill, s.fill === 1 ? 1 : d.opacity / 100); ctx.fill(); }
      if (!s.noLine) ctx.stroke();
    } else {
      const size = s.small ? 11 : s.fs ?? s.size ?? 13;
      ctx.font = `${s.own && d.italic ? 'italic ' : ''}${s.bold || (s.own && d.bold) ? 700 : 500} ${size}px -apple-system, 'Trebuchet MS', Roboto, sans-serif`;
      ctx.textBaseline = 'middle'; ctx.textAlign = s.align ?? 'left';
      const w = ctx.measureText(s.s).width, x0 = s.at.x - (s.align === 'center' ? w / 2 : s.align === 'right' ? w : 0);
      s.box = { x: x0 - 6, y: s.at.y - size / 2 - 5, w: w + 12, h: size + 10 };
      const back = s.tag === true ? c : s.tag === 'self' ? c : s.tag;
      if (back) { ctx.fillStyle = back; ctx.beginPath(); ctx.roundRect(s.box.x, s.box.y, s.box.w, s.box.h, 4); ctx.fill(); }
      ctx.fillStyle = back ? onDark(back) : rgba(c); ctx.fillText(s.s, s.at.x, s.at.y + 0.5);
      if (s.size) d.box = s.box;
    }
  }
  ctx.setLineDash([]); ctx.textAlign = 'left';
}

function near(p, a, b) {
  const l = (b.x - a.x) ** 2 + (b.y - a.y) ** 2, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l)) : 0;
  return dist(p, mix(a, b, t));
}
function inside(p, pts) {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) if ((pts[i].y > p.y) !== (pts[j].y > p.y) && p.x < ((pts[j].x - pts[i].x) * (p.y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) hit = !hit;
  return hit;
}
/** True when the point is on the drawing. */
export function touches(d, p, e, slack = 6) {
  if (d.hidden) return false;
  if (d.box && p.x > d.box.x && p.x < d.box.x + d.box.w && p.y > d.box.y && p.y < d.box.y + d.box.h) return true;
  return shapesOf(d, e).some((s) => {
    if (s.k === 'line') return near(p, ...ends(s)) < slack;
    if (s.k !== 'poly') return false;
    return (s.fill && !s.soft && inside(p, s.pts)) || s.pts.some((q, i) => (i || s.close) && near(p, s.pts[i ? i - 1 : s.pts.length - 1], q) < slack + (s.wide ? 6 : 0));
  });
}
