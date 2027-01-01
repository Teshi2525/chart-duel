/* The indicator library. Each one lists its inputs, what it draws, and how to work it out from the bars.
   A calculation gets b = { o, h, l, c, v, hl2, hlc3, t, n, src } (arrays) and i (the inputs), and returns one array per plot.
   null means "nothing here yet". An array may be longer than the bars, to draw ahead of them. */

// ---------- building blocks ----------
const map = (a, f) => a.map((x, i) => (x === null ? null : f(x, i)));
const zip = (a, b, f) => a.map((x, i) => (x === null || b[i] === null || b[i] === undefined ? null : f(x, b[i], i)));
const sub = (a, b) => zip(a, b, (x, y) => x - y);
const div = (x, y) => (y ? x / y : 0);
const win = (v, n, f) => v.map((_, i) => { if (i < n - 1) return null; const w = v.slice(i - n + 1, i + 1); return w.includes(null) ? null : f(w, i); });
const sum = (v, n) => { let s = 0, bad = 0; return v.map((x, i) => { if (x === null) bad++; else s += x; if (i >= n) { const y = v[i - n]; if (y === null) bad--; else s -= y; } return i >= n - 1 && !bad ? s : null; }); };
const sma = (v, n) => map(sum(v, n), (x) => x / n);
const smooth = (v, n, k) => { let e = null, c = 0, s = 0; return v.map((x) => { if (x === null) return null; if (e === null) { s += x; if (++c < n) return null; e = s / n; return e; } e += k * (x - e); return e; }); };
const ema = (v, n) => smooth(v, n, 2 / (n + 1));
const rma = (v, n) => smooth(v, n, 1 / n);
const wma = (v, n) => win(v, n, (w) => w.reduce((s, x, i) => s + x * (i + 1), 0) / ((n * (n + 1)) / 2));
const hma = (v, n) => wma(zip(wma(v, Math.max(1, Math.round(n / 2))), wma(v, n), (a, b) => 2 * a - b), Math.max(1, Math.round(Math.sqrt(n))));
const high = (v, n) => win(v, n, (w) => Math.max(...w));
const low = (v, n) => win(v, n, (w) => Math.min(...w));
const sd = (v, n) => win(v, n, (w) => { const m = w.reduce((a, x) => a + x, 0) / n; return Math.sqrt(w.reduce((a, x) => a + (x - m) ** 2, 0) / n); });
const back = (v, n) => v.map((_, i) => v[i - n] ?? null);
const diff = (v, n = 1) => sub(v, back(v, n));
const linreg = (v, n, at = 0) => win(v, n, (w) => { const mx = (n - 1) / 2, my = w.reduce((a, x) => a + x, 0) / n; let a = 0, b = 0; w.forEach((y, x) => { a += (x - mx) * (y - my); b += (x - mx) ** 2; }); return my + div(a, b) * (n - 1 - at - mx); });
const tr = (b) => b.h.map((h, i) => (i ? Math.max(h - b.l[i], Math.abs(h - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : h - b.l[i]));
const atr = (b, n) => rma(tr(b), n);
const rsi = (v, n) => { const d = diff(v); return zip(rma(map(d, (x) => Math.max(x, 0)), n), rma(map(d, (x) => Math.max(-x, 0)), n), (u, l) => (l ? 100 - 100 / (1 + u / l) : u ? 100 : 50)); };
const stoch = (c, h, l, n) => c.map((x, i) => { if (x === null || i < n - 1) return null; const a = h.slice(i - n + 1, i + 1), z = l.slice(i - n + 1, i + 1); if (a.includes(null) || z.includes(null)) return null; const top = Math.max(...a), bot = Math.min(...z); return top === bot ? 50 : (100 * (x - bot)) / (top - bot); });
const running = (v) => { let s = 0; return v.map((x) => (s += x ?? 0)); };
const flow = (b) => b.c.map((c, i) => div(2 * c - b.h[i] - b.l[i], b.h[i] - b.l[i]) * b.v[i]);
const band = (mid, w, m) => ({ mid, up: zip(mid, w, (x, y) => x + y * m), low: zip(mid, w, (x, y) => x - y * m) });
const avg = { SMA: sma, EMA: ema, WMA: wma, RMA: rma, HMA: hma };
const dmi = (b, n) => {
  const up = diff(b.h), dn = map(diff(b.l), (x) => -x), t = rma(tr(b).map((x, i) => (i ? x : null)), n);
  const p = zip(rma(zip(up, dn, (u, d) => (u > d && u > 0 ? u : 0)), n), t, (x, y) => 100 * div(x, y)), m = zip(rma(zip(up, dn, (u, d) => (d > u && d > 0 ? d : 0)), n), t, (x, y) => 100 * div(x, y));
  return { p, m, dx: zip(p, m, (x, y) => 100 * div(Math.abs(x - y), x + y)) };
};
/** Turning points with `l` bars before and `r` bars after. */
const pivots = (v, l, r, top) => v.map((x, i) => { if (i < l || i + r >= v.length) return null; for (let j = i - l; j <= i + r; j++) if (j !== i && (top ? v[j] > x || (v[j] === x && j < i) : v[j] < x || (v[j] === x && j < i))) return null; return x; });

// ---------- list ----------
const BLUE = '#2962ff', ORANGE = '#ff6d00', RED = '#f23645', GREEN = '#089981', PURPLE = '#7e57c2', PINK = '#e91e63', CYAN = '#00bcd4', GREY = '#787b86', YELLOW = '#ffb300';
const len = (d, label = 'Length', k = 'len') => [k, label, d, 1, 500];
const num = (k, label, d, min = 1, max = 500, step = 1) => [k, label, d, min, max, step];
const pick = (k, label, d, list) => [k, label, d, list];
const L = {};
const add = (id, name, short, group, inputs, plots, calc, extra = {}) => { L[id] = { id, name, short, group, inputs, plots: plots.map(([k, label, color, kind = 'line', width = 1]) => ({ k, label, color, kind, width })), calc, pane: group !== 'Moving averages' && group !== 'On the price', src: false, levels: [], digits: 2, ...extra }; };
const ma = (id, name, short, d, f, color = BLUE, more = []) => add(id, name, short, 'Moving averages', [len(d), ...more], [['a', 'Average', color]], (b, i) => ({ a: f(b.src, i.len, b, i) }), { src: true });

ma('sma', 'Moving Average Simple', 'MA', 9, sma);
ma('ema', 'Moving Average Exponential', 'EMA', 9, ema, PINK);
ma('wma', 'Moving Average Weighted', 'WMA', 9, wma);
ma('smma', 'Smoothed Moving Average', 'SMMA', 7, rma, PURPLE);
ma('hma', 'Hull Moving Average', 'HMA', 9, hma);
ma('dema', 'Double EMA', 'DEMA', 9, (v, n) => { const e = ema(v, n); return zip(e, ema(e, n), (a, b) => 2 * a - b); }, GREEN);
ma('tema', 'Triple EMA', 'TEMA', 9, (v, n) => { const a = ema(v, n), b = ema(a, n), c = ema(b, n); return a.map((x, i) => (c[i] === null ? null : 3 * x - 3 * b[i] + c[i])); });
ma('vwma', 'Volume Weighted Moving Average', 'VWMA', 20, (v, n, b) => zip(sum(zip(v, b.v, (x, y) => x * y), n), sum(b.v, n), div));
ma('alma', 'Arnaud Legoux Moving Average', 'ALMA', 9, (v, n, b, i) => { const m = i.offset * (n - 1), s = n / i.sigma, w = Array.from({ length: n }, (_, j) => Math.exp(-((j - m) ** 2) / (2 * s * s))), t = w.reduce((a, x) => a + x, 0); return win(v, n, (q) => q.reduce((a, x, j) => a + x * w[j], 0) / t); }, BLUE, [num('offset', 'Offset', 0.85, 0, 1, 0.05), num('sigma', 'Sigma', 6, 1, 20)]);
ma('lsma', 'Least Squares Moving Average', 'LSMA', 25, (v, n) => linreg(v, n));
ma('kama', "Kaufman's Adaptive Moving Average", 'KAMA', 10, (v, n) => { let k = null; return v.map((x, i) => { if (x === null || i < n || v[i - n] === null) return null; let noise = 0; for (let j = i - n + 1; j <= i; j++) noise += Math.abs(v[j] - v[j - 1]); const e = div(Math.abs(x - v[i - n]), noise), s = (e * (2 / 3 - 2 / 31) + 2 / 31) ** 2; k = k === null ? x : k + s * (x - k); return k; }); }, CYAN);
ma('mcginley', 'McGinley Dynamic', 'McGinley', 14, (v, n) => { const e = ema(v, n); let m = null; return v.map((x, i) => { if (e[i] === null) return null; m = m === null ? e[i] : m + (x - m) / Math.max(1, n * (x / m) ** 4); return m; }); });
ma('trima', 'Triangular Moving Average', 'TRIMA', 18, (v, n) => sma(sma(v, Math.ceil(n / 2)), Math.floor(n / 2) + 1), ORANGE);
ma('zlema', 'Zero Lag EMA', 'ZLEMA', 20, (v, n) => ema(zip(v, back(v, Math.floor((n - 1) / 2)), (x, y) => 2 * x - y), n), GREEN);
ma('median', 'Median', 'Median', 9, (v, n) => win(v, n, (w) => { const s = [...w].sort((a, b) => a - b); return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }), GREEN);
add('macross', 'MA Cross', 'MA Cross', 'Moving averages', [len(9, 'Short', 'a'), len(21, 'Long', 'b')], [['a', 'Short', ORANGE], ['b', 'Long', GREEN], ['x', 'Crosses', BLUE, 'dots', 4]], (b, i) => { const s = sma(b.src, i.a), l = sma(b.src, i.b); return { a: s, b: l, x: s.map((x, j) => (j && l[j - 1] !== null && s[j - 1] !== null && (x - l[j]) * (s[j - 1] - l[j - 1]) < 0 ? x : null)) }; }, { src: true });
add('ribbon', 'Moving Average Ribbon', 'MA Ribbon', 'Moving averages', [pick('type', 'Type', 'SMA', Object.keys(avg)), len(20, 'MA 1', 'a'), len(50, 'MA 2', 'b'), len(100, 'MA 3', 'c'), len(200, 'MA 4', 'd')], [['a', 'MA 1', '#f6c309'], ['b', 'MA 2', '#fb9800'], ['c', 'MA 3', '#fb6500'], ['d', 'MA 4', '#f60c0c']], (b, i) => Object.fromEntries(['a', 'b', 'c', 'd'].map((k) => [k, avg[i.type](b.src, i[k])])), { src: true });
add('gmma', 'Guppy Multiple Moving Average', 'GMMA', 'Moving averages', [], [3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60].map((n) => [`e${n}`, `EMA ${n}`, n < 20 ? '#2962ffaa' : '#f23645aa']), (b) => Object.fromEntries([3, 5, 8, 10, 12, 15, 30, 35, 40, 45, 50, 60].map((n) => [`e${n}`, ema(b.src, n)])), { src: true });
add('alligator', 'Williams Alligator', 'Alligator', 'Moving averages', [len(21, 'Jaw', 'j'), len(13, 'Teeth', 't'), len(8, 'Lips', 'l')], [['j', 'Jaw', BLUE], ['t', 'Teeth', PINK], ['l', 'Lips', '#66bb6a']], (b, i) => ({ j: [...Array(8).fill(null), ...rma(b.hl2, i.j)], t: [...Array(5).fill(null), ...rma(b.hl2, i.t)], l: [...Array(3).fill(null), ...rma(b.hl2, i.l)] }));

const P3 = (c = BLUE, mid = ORANGE) => [['mid', 'Middle', mid], ['up', 'Upper', c], ['low', 'Lower', c]];
const on = 'On the price';
add('bb', 'Bollinger Bands', 'BB', on, [len(20), num('mult', 'StdDev', 2, 0.1, 10, 0.1), pick('type', 'Basis MA type', 'SMA', ['SMA', 'EMA', 'WMA', 'RMA'])], P3(), (b, i) => band(avg[i.type](b.src, i.len), sd(b.src, i.len), i.mult), { src: true, fill: ['up', 'low', 0.06] });
add('kc', 'Keltner Channels', 'KC', on, [len(20), num('mult', 'Multiplier', 2, 0.1, 10, 0.1), len(10, 'ATR length', 'atr')], P3(BLUE, BLUE), (b, i) => band(ema(b.src, i.len), atr(b, i.atr), i.mult), { src: true, fill: ['up', 'low', 0.06] });
add('dc', 'Donchian Channels', 'DC', on, [len(20)], P3(), (b, i) => { const up = high(b.h, i.len), lo = low(b.l, i.len); return { up, low: lo, mid: zip(up, lo, (x, y) => (x + y) / 2) }; }, { fill: ['up', 'low', 0.06] });
add('env', 'Envelope', 'Env', on, [len(20), num('pct', 'Percent', 0.1, 0.01, 20, 0.01)], P3(), (b, i) => { const m = sma(b.src, i.len); return { mid: m, up: map(m, (x) => x * (1 + i.pct / 100)), low: map(m, (x) => x * (1 - i.pct / 100)) }; }, { src: true, fill: ['up', 'low', 0.06] });
add('ichimoku', 'Ichimoku Cloud', 'Ichimoku', on, [len(9, 'Conversion line', 'a'), len(26, 'Base line', 'b'), len(52, 'Leading span B', 'c'), len(26, 'Displacement', 'd')], [['conv', 'Conversion line', BLUE], ['base', 'Base line', '#b71c1c'], ['lag', 'Lagging span', '#43a047'], ['sa', 'Leading span A', '#a5d6a7'], ['sb', 'Leading span B', '#ef9a9a']], (b, i) => {
  const mid = (n) => zip(high(b.h, n), low(b.l, n), (x, y) => (x + y) / 2), conv = mid(i.a), base = mid(i.b), gap = Array(Math.max(0, i.d - 1)).fill(null);
  return { conv, base, lag: b.c.map((_, j) => b.c[j + i.d - 1] ?? null), sa: [...gap, ...zip(conv, base, (x, y) => (x + y) / 2)], sb: [...gap, ...mid(i.c)] };
}, { fill: ['sa', 'sb', 0.14] });
add('psar', 'Parabolic SAR', 'SAR', on, [num('start', 'Start', 0.02, 0.001, 1, 0.01), num('inc', 'Increment', 0.02, 0.001, 1, 0.01), num('max', 'Max value', 0.2, 0.01, 1, 0.01)], [['a', 'SAR', BLUE, 'dots', 1.5]], (b, i) => {
  let up = b.c[1] >= b.c[0], ep = up ? b.h[0] : b.l[0], s = up ? b.l[0] : b.h[0], af = i.start;
  return { a: b.c.map((_, j) => {
    if (!j) return null;
    s += af * (ep - s);
    s = up ? Math.min(s, b.l[j - 1], b.l[j - 2] ?? Infinity) : Math.max(s, b.h[j - 1], b.h[j - 2] ?? -Infinity);
    if (up ? b.l[j] < s : b.h[j] > s) { up = !up; s = ep; ep = up ? b.h[j] : b.l[j]; af = i.start; } else if (up ? b.h[j] > ep : b.l[j] < ep) { ep = up ? b.h[j] : b.l[j]; af = Math.min(i.max, af + i.inc); }
    return s;
  }) };
});
add('supertrend', 'Supertrend', 'Supertrend', on, [len(10, 'ATR length'), num('mult', 'Factor', 3, 0.1, 20, 0.1)], [['up', 'Up trend', GREEN, 'trend', 2], ['dn', 'Down trend', RED, 'trend', 2]], (b, i) => {
  const a = atr(b, i.len), up = [], dn = []; let hi = null, lo = null, rise = true;
  b.c.forEach((c, j) => {
    if (a[j] === null) { up.push(null); dn.push(null); return; }
    const u = b.hl2[j] + i.mult * a[j], l = b.hl2[j] - i.mult * a[j], p = b.c[j - 1];
    hi = hi === null || u < hi || p > hi ? u : hi; lo = lo === null || l > lo || p < lo ? l : lo;
    rise = rise ? c >= lo : c > hi;
    up.push(rise ? lo : null); dn.push(rise ? null : hi);
  });
  return { up, dn };
});
add('vwap', 'Volume Weighted Average Price', 'VWAP', on, [num('mult', 'Bands multiplier', 1, 0.1, 10, 0.1), pick('anchor', 'Restart every', 'Hour', ['Hour', '15 minutes', 'Never'])], [['mid', 'VWAP', BLUE], ['up', 'Upper band', '#4caf50'], ['low', 'Lower band', '#4caf50']], (b, i) => {
  let pv = 0, v = 0, pp = 0, k = null; const span = { Hour: 3600e3, '15 minutes': 900e3 }[i.anchor], mid = [], w = [];
  b.hlc3.forEach((x, j) => { const a = span ? Math.floor(b.t[j] / span) : 0; if (a !== k) { k = a; pv = v = pp = 0; } pv += x * b.v[j]; pp += x * x * b.v[j]; v += b.v[j]; mid.push(v ? pv / v : x); w.push(v ? Math.sqrt(Math.max(0, pp / v - (pv / v) ** 2)) : 0); });
  return band(mid, w, i.mult);
}, { fill: ['up', 'low', 0.06] });
add('chandelier', 'Chandelier Exit', 'Chandelier', on, [len(22), num('mult', 'ATR multiplier', 3, 0.1, 20, 0.1)], [['long', 'Long exit', GREEN], ['short', 'Short exit', RED]], (b, i) => { const a = atr(b, i.len); return { long: zip(high(b.h, i.len), a, (x, y) => x - i.mult * y), short: zip(low(b.l, i.len), a, (x, y) => x + i.mult * y) }; });
add('kroll', 'Chande Kroll Stop', 'CKS', on, [len(10, 'ATR length', 'p'), num('x', 'ATR coefficient', 1, 0.1, 20, 0.1), len(9, 'Stop length', 'q')], [['long', 'Long stop', BLUE], ['short', 'Short stop', ORANGE]], (b, i) => { const a = atr(b, i.p); return { short: high(zip(high(b.h, i.p), a, (x, y) => x - i.x * y), i.q), long: low(zip(low(b.l, i.p), a, (x, y) => x + i.x * y), i.q) }; });
add('zigzag', 'Zig Zag', 'Zig Zag', on, [num('pct', 'Price change %', 0.1, 0.01, 20, 0.01)], [['a', 'Line', BLUE, 'line', 2]], (b, i) => {
  const a = Array(b.n).fill(null), need = i.pct / 100; let dir = 0, top = 0, bot = 0;
  for (let j = 1; j < b.n; j++) {
    if (dir >= 0 && b.h[j] > b.h[top]) top = j;
    if (dir <= 0 && b.l[j] < b.l[bot]) bot = j;
    if (dir >= 0 && b.l[j] < b.h[top] * (1 - need)) { a[top] = b.h[top]; dir = -1; bot = j; } else if (dir <= 0 && b.h[j] > b.l[bot] * (1 + need)) { a[bot] = b.l[bot]; dir = 1; top = j; }
  }
  if (dir) a[dir > 0 ? top : bot] = dir > 0 ? b.h[top] : b.l[bot];
  return { a };
});
add('fractal', 'Williams Fractal', 'Fractals', on, [num('len', 'Periods', 2, 1, 20)], [['up', 'Highs', GREEN, 'dots', 3], ['dn', 'Lows', RED, 'dots', 3]], (b, i) => ({ up: pivots(b.h, i.len, i.len, true), dn: pivots(b.l, i.len, i.len, false) }));
add('pivot', 'Pivot Points High Low', 'Pivots HL', on, [num('a', 'Bars before', 10, 1, 100), num('b', 'Bars after', 10, 1, 100)], [['up', 'Pivot high', ORANGE, 'dots', 4], ['dn', 'Pivot low', BLUE, 'dots', 4]], (b, i) => ({ up: pivots(b.h, i.a, i.b, true), dn: pivots(b.l, i.a, i.b, false) }));
add('pivotstd', 'Pivot Points Standard', 'Pivots', on, [num('min', 'Period in minutes', 15, 1, 240)], [['p', 'P', '#fb8c00', 'step'], ...['r1', 'r2', 's1', 's2'].map((k) => [k, k.toUpperCase(), '#fb8c0099', 'step'])], (b, i) => {
  const out = { p: [], r1: [], r2: [], s1: [], s2: [] }; let k = null, h = 0, l = 0, prev = null;
  b.t.forEach((t, j) => { const a = Math.floor(t / (i.min * 60e3)); if (a !== k) { prev = k === null ? null : [h, l, b.c[j - 1]]; k = a; h = b.h[j]; l = b.l[j]; } else { h = Math.max(h, b.h[j]); l = Math.min(l, b.l[j]); }
    const q = prev && (prev[0] + prev[1] + prev[2]) / 3, r = prev && prev[0] - prev[1];
    for (const [n, v] of Object.entries({ p: q, r1: prev && 2 * q - prev[1], s1: prev && 2 * q - prev[0], r2: prev && q + r, s2: prev && q - r })) out[n].push(v); });
  return out;
});
add('linregband', 'Linear Regression Bands', 'LinReg', on, [len(50), num('mult', 'Deviation', 2, 0.1, 10, 0.1)], P3(BLUE, RED), (b, i) => band(linreg(b.src, i.len), sd(b.src, i.len), i.mult), { src: true, fill: ['up', 'low', 0.06] });
add('hilo', 'High and Low of Period', 'Hi/Lo', on, [len(60, 'Bars')], [['up', 'High', GREEN, 'step'], ['low', 'Low', RED, 'step']], (b, i) => ({ up: high(b.h, i.len), low: low(b.l, i.len) }));

const mo = 'Momentum', one = (c = BLUE, label = 'Line', kind) => [['a', label, c, kind]], sig = (a = BLUE, b = ORANGE) => [['a', 'Line', a], ['b', 'Signal', b]], px = { digits: 'px' };
add('rsi', 'Relative Strength Index', 'RSI', mo, [len(14), len(14, 'Smoothing length', 'ma')], [['a', 'RSI', PURPLE], ['b', 'RSI-based MA', '#fdd835']], (b, i) => { const a = rsi(b.src, i.len); return { a, b: sma(a, i.ma) }; }, { src: true, levels: [70, 50, 30], off: ['b'] });
add('macd', 'MACD', 'MACD', mo, [len(12, 'Fast length', 'fast'), len(26, 'Slow length', 'slow'), len(9, 'Signal smoothing', 'sig')], [['h', 'Histogram', '#26a69a', 'hist'], ['a', 'MACD', BLUE], ['b', 'Signal', ORANGE]], (b, i) => { const a = sub(ema(b.src, i.fast), ema(b.src, i.slow)), s = ema(a, i.sig); return { h: sub(a, s), a, b: s }; }, { src: true, ...px });
add('stoch', 'Stochastic', 'Stoch', mo, [len(14, '%K length'), num('k', '%K smoothing', 1), num('d', '%D smoothing', 3)], sig(), (b, i) => { const a = sma(stoch(b.c, b.h, b.l, i.len), i.k); return { a, b: sma(a, i.d) }; }, { levels: [80, 50, 20] });
add('stochrsi', 'Stochastic RSI', 'Stoch RSI', mo, [num('k', 'K', 3), num('d', 'D', 3), len(14, 'RSI length', 'r'), len(14, 'Stochastic length')], sig(), (b, i) => { const r = rsi(b.src, i.r), a = sma(stoch(r, r, r, i.len), i.k); return { a, b: sma(a, i.d) }; }, { src: true, levels: [80, 50, 20] });
add('cci', 'Commodity Channel Index', 'CCI', mo, [len(20)], one(), (b, i) => { const m = sma(b.hlc3, i.len); return { a: win(b.hlc3, i.len, (w, j) => div(b.hlc3[j] - m[j], (0.015 * w.reduce((a, x) => a + Math.abs(x - m[j]), 0)) / i.len)) }; }, { levels: [100, 0, -100] });
add('willr', 'Williams %R', '%R', mo, [len(14)], one(PURPLE), (b, i) => ({ a: map(stoch(b.c, b.h, b.l, i.len), (x) => x - 100) }), { levels: [-20, -50, -80] });
add('mom', 'Momentum', 'Mom', mo, [len(10)], one(), (b, i) => ({ a: diff(b.src, i.len) }), { src: true, levels: [0], ...px });
add('roc', 'Rate of Change', 'ROC', mo, [len(9)], one(), (b, i) => ({ a: zip(b.src, back(b.src, i.len), (x, y) => (100 * (x - y)) / y) }), { src: true, levels: [0], digits: 3 });
add('ao', 'Awesome Oscillator', 'AO', mo, [], one(GREEN, 'Bars', 'hist'), (b) => ({ a: sub(sma(b.hl2, 5), sma(b.hl2, 34)) }), px);
add('ac', 'Accelerator Oscillator', 'AC', mo, [], one(GREEN, 'Bars', 'hist'), (b) => { const a = sub(sma(b.hl2, 5), sma(b.hl2, 34)); return { a: sub(a, sma(a, 5)) }; }, px);
add('uo', 'Ultimate Oscillator', 'UO', mo, [len(7, 'Fast', 'x'), len(14, 'Middle', 'y'), len(28, 'Slow', 'z')], one(RED), (b, i) => { const lo = b.l.map((l, j) => Math.min(l, b.c[j - 1] ?? l)), bp = b.c.map((c, j) => c - lo[j]), t = tr(b), r = (n) => zip(sum(bp, n), sum(t, n), div), x = r(i.x), y = r(i.y), z = r(i.z); return { a: x.map((q, j) => (q === null || y[j] === null || z[j] === null ? null : (100 * (4 * q + 2 * y[j] + z[j])) / 7)) }; }, { levels: [70, 50, 30] });
add('trix', 'TRIX', 'TRIX', mo, [len(18)], one(RED), (b, i) => { const e = ema(ema(ema(map(b.src, Math.log), i.len), i.len), i.len); return { a: map(diff(e), (x) => 10000 * x) }; }, { src: true, levels: [0] });
add('tsi', 'True Strength Index', 'TSI', mo, [len(25, 'Long length', 'l'), len(13, 'Short length', 's'), len(13, 'Signal length', 'g')], sig(BLUE, PINK), (b, i) => { const d = diff(b.src), f = (v) => ema(ema(v, i.l), i.s), a = zip(f(d), f(map(d, Math.abs)), (x, y) => 100 * div(x, y)); return { a, b: ema(a, i.g) }; }, { src: true, levels: [0] });
add('ppo', 'Price Oscillator', 'PPO', mo, [len(10, 'Short length', 's'), len(21, 'Long length', 'l')], one(), (b, i) => { const l = sma(b.src, i.l); return { a: zip(sub(sma(b.src, i.s), l), l, (x, y) => (100 * x) / y) }; }, { src: true, levels: [0], digits: 3 });
add('dpo', 'Detrended Price Oscillator', 'DPO', mo, [len(21)], one('#43a047'), (b, i) => ({ a: sub(b.src, back(sma(b.src, i.len), Math.floor(i.len / 2) + 1)) }), { src: true, levels: [0], ...px });
add('cmo', 'Chande Momentum Oscillator', 'ChandeMO', mo, [len(9)], one(), (b, i) => { const d = diff(b.src); return { a: zip(sum(map(d, (x) => Math.max(x, 0)), i.len), sum(map(d, (x) => Math.max(-x, 0)), i.len), (u, l) => 100 * div(u - l, u + l)) }; }, { src: true, levels: [50, 0, -50] });
add('rvgi', 'Relative Vigor Index', 'RVGI', mo, [len(10)], sig(GREEN, RED), (b, i) => { const s = (v) => v.map((x, j) => (j < 3 || v[j - 3] === null ? null : (x + 2 * v[j - 1] + 2 * v[j - 2] + v[j - 3]) / 6)), a = zip(sum(s(b.c.map((c, j) => c - b.o[j])), i.len), sum(s(b.h.map((h, j) => h - b.l[j])), i.len), div); return { a, b: s(a) }; }, { levels: [0], digits: 3 });
add('fisher', 'Fisher Transform', 'Fisher', mo, [len(9)], sig(), (b, i) => { let x = 0, f = 0; const s = stoch(b.hl2, b.hl2, b.hl2, i.len), a = s.map((k) => { if (k === null) return null; x = Math.max(-0.999, Math.min(0.999, 0.66 * (k / 100 - 0.5) + 0.67 * x)); f = 0.5 * Math.log((1 + x) / (1 - x)) + 0.5 * f; return f; }); return { a, b: back(a, 1) }; }, { levels: [1.5, 0, -1.5] });
add('crsi', 'Connors RSI', 'CRSI', mo, [len(3, 'RSI length', 'r'), len(2, 'Up/down length', 'u'), len(100, 'ROC length', 'p')], one(), (b, i) => { let s = 0; const run = b.src.map((x, j) => { const d = j ? x - b.src[j - 1] : 0; s = d > 0 ? Math.max(1, s + 1) : d < 0 ? Math.min(-1, s - 1) : 0; return s; }), roc = zip(b.src, back(b.src, 1), (x, y) => x / y - 1), rank = roc.map((x, j) => { if (j < i.p + 1) return null; let n = 0; for (let k = 1; k <= i.p; k++) if (roc[j - k] <= x) n++; return (100 * n) / i.p; }), a = rsi(b.src, i.r), u = rsi(run, i.u); return { a: a.map((x, j) => (x === null || u[j] === null || rank[j] === null ? null : (x + u[j] + rank[j]) / 3)) }; }, { src: true, levels: [70, 50, 30] });
add('smi', 'SMI Ergodic', 'SMI', mo, [len(20, 'Long length', 'l'), len(5, 'Short length', 's'), len(5, 'Signal length', 'g')], sig(), (b, i) => { const d = diff(b.src), f = (v) => ema(ema(v, i.l), i.s), a = zip(f(d), f(map(d, Math.abs)), div); return { a, b: ema(a, i.g) }; }, { src: true, levels: [0], digits: 3 });
add('coppock', 'Coppock Curve', 'Coppock', mo, [len(10, 'WMA length', 'w'), len(14, 'Long ROC', 'l'), len(11, 'Short ROC', 's')], one(), (b, i) => { const r = (n) => zip(b.src, back(b.src, n), (x, y) => (100 * (x - y)) / y); return { a: wma(zip(r(i.l), r(i.s), (x, y) => x + y), i.w) }; }, { src: true, levels: [0], digits: 3 });
add('kst', 'Know Sure Thing', 'KST', mo, [len(9, 'Signal length', 'g')], sig(GREEN, RED), (b, i) => { const r = (n, m) => sma(zip(b.src, back(b.src, n), (x, y) => (100 * (x - y)) / y), m), q = [r(10, 10), r(15, 10), r(20, 10), r(30, 15)], a = q[3].map((x, j) => (x === null ? null : q[0][j] + 2 * q[1][j] + 3 * q[2][j] + 4 * x)); return { a, b: sma(a, i.g) }; }, { src: true, levels: [0], digits: 3 });
add('bop', 'Balance of Power', 'BOP', mo, [], one(RED), (b) => ({ a: b.c.map((c, j) => div(c - b.o[j], b.h[j] - b.l[j])) }), { levels: [0] });
add('bbp', 'Bull Bear Power', 'BBP', mo, [len(13)], one(GREEN, 'Bars', 'hist'), (b, i) => { const e = ema(b.c, i.len); return { a: map(e, (x, j) => b.h[j] + b.l[j] - 2 * x) }; }, px);

const tn = 'Trend';
add('adx', 'Average Directional Index', 'ADX', tn, [len(14, 'DI length'), len(14, 'ADX smoothing', 's')], one(RED, 'ADX'), (b, i) => ({ a: rma(dmi(b, i.len).dx, i.s) }), { levels: [25] });
add('dmi', 'Directional Movement Index', 'DMI', tn, [len(14, 'DI length'), len(14, 'ADX smoothing', 's')], [['a', 'ADX', PINK], ['p', '+DI', BLUE], ['m', '−DI', ORANGE]], (b, i) => { const d = dmi(b, i.len); return { a: rma(d.dx, i.s), p: d.p, m: d.m }; });
const aroon = (b, n) => ({ up: win(b.h, n + 1, (w) => (100 * w.lastIndexOf(Math.max(...w))) / n), dn: win(b.l, n + 1, (w) => (100 * w.lastIndexOf(Math.min(...w))) / n) });
add('aroon', 'Aroon', 'Aroon', tn, [len(14)], [['up', 'Aroon up', ORANGE], ['dn', 'Aroon down', BLUE]], (b, i) => aroon(b, i.len));
add('aroonosc', 'Aroon Oscillator', 'Aroon Osc', tn, [len(14)], one(), (b, i) => { const a = aroon(b, i.len); return { a: sub(a.up, a.dn) }; }, { levels: [90, 0, -90] });
add('vortex', 'Vortex Indicator', 'VI', tn, [len(14)], [['p', 'VI +', BLUE], ['m', 'VI −', PINK]], (b, i) => { const t = sum(tr(b), i.len), f = (x, y) => zip(sum(x.map((q, j) => (j ? Math.abs(q - y[j - 1]) : null)), i.len), t, div); return { p: f(b.h, b.l), m: f(b.l, b.h) }; }, { levels: [1], digits: 3 });
add('chop', 'Choppiness Index', 'CHOP', tn, [len(14)], one(), (b, i) => { const t = sum(tr(b), i.len), h = high(b.h, i.len), l = low(b.l, i.len); return { a: map(t, (x, j) => (h[j] > l[j] && i.len > 1 ? (100 * Math.log10(x / (h[j] - l[j]))) / Math.log10(i.len) : 50)) }; }, { levels: [61.8, 50, 38.2] });
add('mass', 'Mass Index', 'Mass', tn, [len(10)], one(), (b, i) => { const e = ema(b.h.map((h, j) => h - b.l[j]), 9); return { a: sum(zip(e, ema(e, 9), div), i.len) }; });
add('slope', 'Linear Regression Slope', 'LR Slope', tn, [len(20)], one(GREEN, 'Bars', 'hist'), (b, i) => ({ a: sub(linreg(b.src, i.len), linreg(b.src, i.len, 1)) }), { src: true, ...px });
add('trendstrength', 'Trend Strength Index', 'Trend SI', tn, [len(20)], one(), (b, i) => ({ a: win(b.src, i.len, (w) => { const n = w.length, mx = (n - 1) / 2, my = w.reduce((a, x) => a + x, 0) / n; let xy = 0, xx = 0, yy = 0; w.forEach((y, x) => { xy += (x - mx) * (y - my); xx += (x - mx) ** 2; yy += (y - my) ** 2; }); return div(xy, Math.sqrt(xx * yy)); }) }), { src: true, levels: [0] });

const vt = 'Volatility';
add('atr', 'Average True Range', 'ATR', vt, [len(14), pick('type', 'Smoothing', 'RMA', ['RMA', 'SMA', 'EMA', 'WMA'])], one('#b71c1c', 'ATR'), (b, i) => ({ a: avg[i.type](tr(b), i.len) }), px);
add('bbb', 'Bollinger Bands %b', 'BB %b', vt, [len(20), num('mult', 'StdDev', 2, 0.1, 10, 0.1)], one(CYAN), (b, i) => { const q = band(sma(b.src, i.len), sd(b.src, i.len), i.mult); return { a: map(q.up, (u, j) => (u === q.low[j] ? 0.5 : (b.src[j] - q.low[j]) / (u - q.low[j]))) }; }, { src: true, levels: [1, 0.5, 0] });
add('bbw', 'Bollinger BandWidth', 'BBW', vt, [len(20), num('mult', 'StdDev', 2, 0.1, 10, 0.1)], one(), (b, i) => { const q = band(sma(b.src, i.len), sd(b.src, i.len), i.mult); return { a: map(q.up, (u, j) => (100 * (u - q.low[j])) / q.mid[j]) }; }, { src: true, digits: 3 });
add('stdev', 'Standard Deviation', 'StdDev', vt, [len(20)], one(), (b, i) => ({ a: sd(b.src, i.len) }), { src: true, ...px });
add('hv', 'Historical Volatility', 'HV', vt, [len(10)], one(), (b, i) => { const year = (365 * 864e5) / Math.max(1, (b.t[1] ?? 1) - b.t[0]); return { a: map(sd(zip(b.c, back(b.c, 1), (x, y) => Math.log(x / y)), i.len), (x) => 100 * x * Math.sqrt(year)) }; });
add('rvi', 'Relative Volatility Index', 'RVI', vt, [len(10)], one(PURPLE), (b, i) => { const s = sd(b.src, i.len), d = diff(b.src), u = ema(map(s, (x, j) => (d[j] > 0 ? x : 0)), 14), l = ema(map(s, (x, j) => (d[j] <= 0 ? x : 0)), 14); return { a: zip(u, l, (x, y) => (x + y ? (100 * x) / (x + y) : 50)) }; }, { src: true, levels: [80, 50, 20] });
add('ulcer', 'Ulcer Index', 'Ulcer', vt, [len(14)], one(RED), (b, i) => ({ a: map(sma(zip(b.c, high(b.c, i.len), (c, h) => ((100 * (c - h)) / h) ** 2), i.len), Math.sqrt) }), { digits: 3 });
add('truerange', 'True Range', 'TR', vt, [], one(GREY, 'Bars', 'col'), (b) => ({ a: tr(b) }), px);

const vo = 'Volume', big = { digits: 'vol' };
add('vol', 'Volume', 'Vol', vo, [len(20, 'MA length')], [['a', 'Volume', GREEN, 'vol'], ['b', 'Volume MA', BLUE]], (b, i) => ({ a: b.v, b: sma(b.v, i.len) }), { ...big, pane: false, under: true, off: ['b'] });
add('obv', 'On Balance Volume', 'OBV', vo, [], one(), (b) => ({ a: running(b.c.map((c, j) => (j ? Math.sign(c - b.c[j - 1]) * b.v[j] : 0))) }), big);
add('mfi', 'Money Flow Index', 'MFI', vo, [len(14)], one(PURPLE), (b, i) => { const d = diff(b.hlc3), f = (s) => sum(map(d, (x, j) => (Math.sign(x) === s ? b.hlc3[j] * b.v[j] : 0)), i.len); return { a: zip(f(1), f(-1), (u, l) => (u + l ? (100 * u) / (u + l) : 50)) }; }, { levels: [80, 50, 20] });
add('cmf', 'Chaikin Money Flow', 'CMF', vo, [len(20)], one('#43a047'), (b, i) => ({ a: zip(sum(flow(b), i.len), sum(b.v, i.len), div) }), { levels: [0] });
add('ad', 'Accumulation/Distribution', 'Accum/Dist', vo, [], one('#827717'), (b) => ({ a: running(flow(b)) }), big);
add('chosc', 'Chaikin Oscillator', 'Chaikin Osc', vo, [len(3, 'Fast length', 'f'), len(10, 'Slow length', 's')], one(PINK), (b, i) => { const a = running(flow(b)); return { a: sub(ema(a, i.f), ema(a, i.s)) }; }, { levels: [0], ...big });
add('pvt', 'Price Volume Trend', 'PVT', vo, [], one(), (b) => ({ a: running(b.c.map((c, j) => (j ? ((c - b.c[j - 1]) / b.c[j - 1]) * b.v[j] : 0))) }), { digits: 2 });
add('efi', "Elder's Force Index", 'EFI', vo, [len(13)], one(RED), (b, i) => ({ a: ema(zip(diff(b.c), b.v, (x, y) => x * y), i.len) }), { levels: [0], ...big });
add('volosc', 'Volume Oscillator', 'Volume Osc', vo, [len(5, 'Short length', 's'), len(10, 'Long length', 'l')], one(), (b, i) => { const l = ema(b.v, i.l); return { a: zip(sub(ema(b.v, i.s), l), l, (x, y) => 100 * div(x, y)) }; }, { levels: [0] });
add('nvi', 'Net Volume', 'Net Vol', vo, [], one(GREEN, 'Bars', 'hist'), (b) => ({ a: b.c.map((c, j) => (j ? Math.sign(c - b.c[j - 1]) * b.v[j] : 0)) }), big);
add('klinger', 'Klinger Oscillator', 'Klinger', vo, [], sig(BLUE, '#43a047'), (b) => { const v = map(diff(b.hlc3), (x, j) => (x >= 0 ? b.v[j] : -b.v[j])), a = sub(ema(v, 34), ema(v, 55)); return { a, b: ema(a, 13) }; }, big);
add('rvol', 'Relative Volume', 'RVOL', vo, [len(20)], one(GREY, 'Bars', 'col'), (b, i) => ({ a: zip(b.v, sma(b.v, i.len), div) }), { levels: [1] });

export const LIB = L;
export const IND_GROUPS = [...new Set(Object.values(L).map((d) => d.group))];

// ---------- one indicator on a chart ----------
export const SOURCES = [['close', 'Close'], ['open', 'Open'], ['high', 'High'], ['low', 'Low'], ['hl2', '(H + L) / 2'], ['hlc3', '(H + L + C) / 3'], ['ohlc4', '(O + H + L + C) / 4']];
const isColor = (c) => /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(c);

/** A fresh indicator with its standard settings. `raw` may hold saved settings; anything unknown or out of range is dropped. */
export function makeInd(type, raw = {}) {
  const d = Object.hasOwn(L, type) ? L[type] : null;
  if (!d) return null;
  const inputs = Object.fromEntries(d.inputs.map(([k, , def, min, max, step]) => {
    const v = raw.in?.[k];
    if (Array.isArray(min)) return [k, min.includes(v) ? v : def];
    return [k, Number.isFinite(v) ? Math.min(max, Math.max(min, step && step % 1 ? v : Math.round(v))) : def];
  }));
  if (d.src) inputs.src = SOURCES.some(([s]) => s === raw.in?.src) ? raw.in.src : 'close';
  return {
    id: typeof raw.id === 'string' && /^i\w{1,23}$/.test(raw.id) ? raw.id : `i${Math.random().toString(36).slice(2, 10)}`, type, hide: !!raw.hide, fill: raw.fill !== false, in: inputs,
    st: Object.fromEntries(d.plots.map((p) => { const s = raw.st?.[p.k] ?? {}; return [p.k, { on: typeof s.on === 'boolean' ? s.on : !d.off?.includes(p.k), color: isColor(s.color) ? s.color : p.color, width: s.width >= 1 && s.width <= 8 ? s.width : p.width, style: [0, 1, 2, 3, 4].includes(s.style) ? s.style : 0 }]; })),
    lv: d.levels.map((v, n) => (Number.isFinite(raw.lv?.[n]) ? raw.lv[n] : v)),
  };
}
/** "BB 20 2": the short name with its numbers, as in the top left corner of the chart. */
export const indTitle = (ind) => [L[ind.type].short, ...L[ind.type].inputs.map(([k]) => ind.in[k])].join(' ');

export function barsOf(list) {
  const b = { n: list.length, t: [], o: [], h: [], l: [], c: [], v: [], hl2: [], hlc3: [], ohlc4: [] };
  for (const x of list) { b.t.push(x.t); b.o.push(x.o); b.h.push(x.h); b.l.push(x.l); b.c.push(x.c); b.v.push(x.v ?? 0); b.hl2.push((x.h + x.l) / 2); b.hlc3.push((x.h + x.l + x.c) / 3); b.ohlc4.push((x.o + x.h + x.l + x.c) / 4); }
  return b;
}
const FROM = { open: 'o', high: 'h', low: 'l', close: 'c' };
export const runInd = (ind, b) => L[ind.type].calc({ ...b, src: b[FROM[ind.in.src] ?? ind.in.src] ?? b.c }, ind.in);
