// Built-in indicators, uploaded indicators and the code that draws both.
//
// Both kinds have the same shape:
//   name, overlay (true draws on the price, false gets its own panel),
//   inputs, plots, levels (fixed lines), and calculate(data) -> { plot: list }.
// calculate can also return colors: { plot: list } to color each bar.
const C = { gold: "#ffc53d", sky: "#5cc8ff", pink: "#ff7ac6", mint: "#4be3b0", red: "#ff6b74", white: "#ffffff", violet: "#b9a2ff" };
const line = (color, width = 2) => ({ type: "line", color, width });

const BUILT_IN = {
  sma: { name: "Moving Average (SMA)", overlay: true, inputs: { length: 20 }, plots: { ma: line(C.sky) },
    calculate: ({ close, inputs, ta }) => ({ ma: ta.sma(close, inputs.length) }) },
  ema: { name: "Exponential Moving Average (EMA)", overlay: true, inputs: { length: 20 }, plots: { ma: line(C.gold) },
    calculate: ({ close, inputs, ta }) => ({ ma: ta.ema(close, inputs.length) }) },
  wma: { name: "Weighted Moving Average (WMA)", overlay: true, inputs: { length: 20 }, plots: { ma: line(C.mint) },
    calculate: ({ close, inputs, ta }) => ({ ma: ta.wma(close, inputs.length) }) },
  ribbon: { name: "EMA Ribbon", overlay: true, inputs: { fast: 9, middle: 21, slow: 50, slowest: 200 },
    plots: { fast: line(C.mint, 1), middle: line(C.gold, 1), slow: line(C.pink, 1), slowest: line(C.white, 2) },
    calculate: ({ close, inputs, ta }) => ({ fast: ta.ema(close, inputs.fast), middle: ta.ema(close, inputs.middle),
      slow: ta.ema(close, inputs.slow), slowest: ta.ema(close, inputs.slowest) }) },
  vwap: { name: "VWAP (daily)", overlay: true, inputs: {}, plots: { vwap: line(C.pink) },
    calculate({ time, hlc3, volume }) {
      let day = null, money = 0, total = 0;
      return { vwap: hlc3.map((price, i) => {
        const today = Math.floor(time[i] / 86400);
        if (today !== day) { day = today; money = total = 0; }
        money += price * volume[i];
        total += volume[i];
        return total ? money / total : NaN;
      }) };
    } },
  bollinger: { name: "Bollinger Bands", overlay: true, inputs: { length: 20, deviations: 2 },
    plots: { middle: line(C.gold, 1), upper: line(C.sky, 1), lower: line(C.sky, 1) },
    calculate({ close, inputs, ta }) {
      const middle = ta.sma(close, inputs.length), sd = ta.stdev(close, inputs.length);
      return { middle, upper: middle.map((m, i) => m + sd[i] * inputs.deviations), lower: middle.map((m, i) => m - sd[i] * inputs.deviations) };
    } },
  keltner: { name: "Keltner Channels", overlay: true, inputs: { length: 20, multiplier: 2 },
    plots: { middle: line(C.gold, 1), upper: line(C.violet, 1), lower: line(C.violet, 1) },
    calculate({ high, low, close, inputs, ta }) {
      const middle = ta.ema(close, inputs.length), range = ta.atr(high, low, close, inputs.length);
      return { middle, upper: middle.map((m, i) => m + range[i] * inputs.multiplier), lower: middle.map((m, i) => m - range[i] * inputs.multiplier) };
    } },
  donchian: { name: "Donchian Channels", overlay: true, inputs: { length: 20 },
    plots: { upper: line(C.mint, 1), middle: line(C.white, 1), lower: line(C.red, 1) },
    calculate({ high, low, inputs, ta }) {
      const upper = ta.highest(high, inputs.length), lower = ta.lowest(low, inputs.length);
      return { upper, lower, middle: upper.map((u, i) => (u + lower[i]) / 2) };
    } },
  supertrend: { name: "Supertrend", overlay: true, inputs: { length: 10, multiplier: 3 }, plots: { trend: line(C.mint) },
    calculate({ high, low, close, hl2, inputs, ta }) {
      const range = ta.atr(high, low, close, inputs.length);
      let upper = NaN, lower = NaN, rising = true;
      const colors = [];
      const trend = close.map((price, i) => {
        if (!Number.isFinite(range[i])) { colors.push(null); return NaN; }
        const top = hl2[i] + inputs.multiplier * range[i], bottom = hl2[i] - inputs.multiplier * range[i];
        const before = close[i - 1];
        const lastUpper = upper, lastLower = lower;
        upper = !(before <= lastUpper) || top < lastUpper ? top : lastUpper;
        lower = !(before >= lastLower) || bottom > lastLower ? bottom : lastLower;
        if (price > lastUpper) rising = true;
        else if (price < lastLower) rising = false;
        colors.push(rising ? "#4be3b0" : "#ff6b74");
        return rising ? lower : upper;
      });
      return { trend, colors: { trend: colors } };
    } },
  psar: { name: "Parabolic SAR", overlay: true, inputs: { step: 0.02, maximum: 0.2 }, plots: { sar: { type: "dots", color: C.sky } },
    calculate({ high, low, inputs }) {
      let rising = true, sar = low[0], extreme = high[0], speed = inputs.step;
      return { sar: high.map((h, i) => {
        if (i === 0) return NaN;
        sar += speed * (extreme - sar);
        const l = low[i];
        const back = Math.max(0, i - 2);
        sar = rising ? Math.min(sar, low[i - 1], low[back]) : Math.max(sar, high[i - 1], high[back]);
        if (rising ? l < sar : h > sar) {
          rising = !rising;
          sar = extreme;
          extreme = rising ? h : l;
          speed = inputs.step;
        } else if (rising ? h > extreme : l < extreme) {
          extreme = rising ? h : l;
          speed = Math.min(inputs.maximum, speed + inputs.step);
        }
        return sar;
      }) };
    } },
  volume: { name: "Volume", overlay: false, inputs: { average: 20 },
    plots: { volume: { type: "histogram", color: C.sky }, average: line(C.gold, 1) },
    calculate: ({ open, close, volume, inputs, ta }) => ({ volume, average: ta.sma(volume, inputs.average),
      colors: { volume: close.map((c, i) => (c >= open[i] ? "#4be3b0" : "#ff6b74")) } }) },
  rsi: { name: "Relative Strength Index (RSI)", overlay: false, inputs: { length: 14 }, plots: { rsi: line(C.violet) }, levels: [30, 70],
    calculate: ({ close, inputs, ta }) => ({ rsi: ta.rsi(close, inputs.length) }) },
  macd: { name: "MACD", overlay: false, inputs: { fast: 12, slow: 26, signal: 9 },
    plots: { histogram: { type: "histogram", color: C.mint }, macd: line(C.sky), signal: line(C.gold) },
    calculate({ close, inputs, ta }) {
      const result = ta.macd(close, inputs.fast, inputs.slow, inputs.signal);
      return { ...result, colors: { histogram: result.histogram.map((x) => (x >= 0 ? "#4be3b0" : "#ff6b74")) } };
    } },
  stochastic: { name: "Stochastic", overlay: false, inputs: { length: 14, smoothK: 3, smoothD: 3 }, plots: { k: line(C.sky), d: line(C.gold) }, levels: [20, 80],
    calculate({ high, low, close, inputs, ta }) {
      const top = ta.highest(high, inputs.length), bottom = ta.lowest(low, inputs.length);
      const raw = close.map((c, i) => (top[i] === bottom[i] ? 50 : (100 * (c - bottom[i])) / (top[i] - bottom[i])));
      const k = ta.sma(raw, inputs.smoothK);
      return { k, d: ta.sma(k, inputs.smoothD) };
    } },
  atr: { name: "Average True Range (ATR)", overlay: false, inputs: { length: 14 }, plots: { atr: line(C.red) },
    calculate: ({ high, low, close, inputs, ta }) => ({ atr: ta.atr(high, low, close, inputs.length) }) },
  adx: { name: "ADX and DI", overlay: false, inputs: { length: 14 }, plots: { adx: line(C.white), plus: line(C.mint, 1), minus: line(C.red, 1) }, levels: [20],
    calculate({ high, low, close, inputs, ta }) {
      const up = ta.change(high), down = ta.change(low).map((x) => -x);
      const range = ta.atr(high, low, close, inputs.length);
      const plus = ta.rma(up.map((u, i) => (u > down[i] && u > 0 ? u : 0)), inputs.length).map((x, i) => (100 * x) / range[i]);
      const minus = ta.rma(down.map((d, i) => (d > up[i] && d > 0 ? d : 0)), inputs.length).map((x, i) => (100 * x) / range[i]);
      const adx = ta.rma(plus.map((p, i) => (100 * Math.abs(p - minus[i])) / (p + minus[i] || 1)), inputs.length);
      return { adx, plus, minus };
    } },
  cci: { name: "Commodity Channel Index (CCI)", overlay: false, inputs: { length: 20 }, plots: { cci: line(C.sky) }, levels: [-100, 100],
    calculate({ hlc3, inputs, ta }) {
      const mean = ta.sma(hlc3, inputs.length);
      return { cci: hlc3.map((price, i) => {
        if (!Number.isFinite(mean[i])) return NaN;
        let off = 0;
        for (let j = i - inputs.length + 1; j <= i; j++) off += Math.abs(hlc3[j] - mean[i]);
        return off ? (price - mean[i]) / ((0.015 * off) / inputs.length) : 0;
      }) };
    } },
  williams: { name: "Williams %R", overlay: false, inputs: { length: 14 }, plots: { r: line(C.pink) }, levels: [-80, -20],
    calculate({ high, low, close, inputs, ta }) {
      const top = ta.highest(high, inputs.length), bottom = ta.lowest(low, inputs.length);
      return { r: close.map((c, i) => (top[i] === bottom[i] ? -50 : (-100 * (top[i] - c)) / (top[i] - bottom[i]))) };
    } },
  mfi: { name: "Money Flow Index (MFI)", overlay: false, inputs: { length: 14 }, plots: { mfi: line(C.mint) }, levels: [20, 80],
    calculate({ hlc3, volume, inputs, ta }) {
      const move = ta.change(hlc3);
      const up = ta.sum(move.map((m, i) => (m > 0 ? hlc3[i] * volume[i] : 0)), inputs.length);
      const down = ta.sum(move.map((m, i) => (m < 0 ? hlc3[i] * volume[i] : 0)), inputs.length);
      return { mfi: up.map((u, i) => (down[i] ? 100 - 100 / (1 + u / down[i]) : Number.isFinite(u) ? 100 : NaN)) };
    } },
  obv: { name: "On Balance Volume (OBV)", overlay: false, inputs: {}, plots: { obv: line(C.sky) },
    calculate({ close, volume }) {
      let total = 0;
      return { obv: close.map((c, i) => (total += i ? Math.sign(c - close[i - 1]) * volume[i] : 0)) };
    } },
  momentum: { name: "Momentum", overlay: false, inputs: { length: 10 }, plots: { momentum: line(C.gold) }, levels: [0],
    calculate: ({ close, inputs, ta }) => ({ momentum: ta.change(close, inputs.length) }) },
};

const TEMPLATE = `// My indicator: two moving averages
indicator({
  name: "My crossover",
  overlay: true,            // true: on the price. false: in its own panel
  inputs: { fast: 9, slow: 21 },
  plots: {
    fast: { type: "line", color: "#4be3b0", width: 2 },
    slow: { type: "line", color: "#ff6b74", width: 2 },
  },
  // You get lists, oldest first: open, high, low, close, volume,
  // time, hl2 and hlc3. Return one list for each plot above.
  calculate({ close, inputs, ta }) {
    return {
      fast: ta.ema(close, inputs.fast),
      slow: ta.ema(close, inputs.slow),
    };
  },
});
`;

// ---------- Uploaded indicators ----------

// Code people upload can come from strangers, so it never runs in this page.
// It runs in a worker inside a locked-down frame: no wallet, no page, no
// internet. If it hangs, the frame is thrown away.
class Sandbox {
  static PAGE = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:">
    <script>let worker;
    onmessage = ({ data }) => {
      if (!data.start) return worker.postMessage(data);
      worker = new Worker(URL.createObjectURL(new Blob([data.start], { type: "text/javascript" })));
      worker.onmessage = (m) => parent.postMessage(m.data, "*");
      worker.onerror = (e) => parent.postMessage({ error: e.message || "The indicator stopped working." }, "*");
    };
    parent.postMessage({ ready: true }, "*");<\/script>`;
  static WORKER = `const ta = (${makeTA})();
    const reply = postMessage.bind(self);
    let found = null;
    const indicator = (definition) => { found = definition; };
    onmessage = ({ data }) => {
      try {
        if (data.code !== undefined) {
          (0, eval)(data.code);
          if (!found || typeof found.calculate !== "function") throw new Error("The file needs indicator({ ... }) with a calculate function.");
          const { calculate, ...about } = found;
          reply({ about: JSON.parse(JSON.stringify(about)) });
        } else {
          reply({ values: found.calculate({ ...data.bars, inputs: data.inputs, ta }) });
        }
      } catch (error) { reply({ error: String(error && error.message || error) }); }
    };`;

  constructor() {
    this.waiting = null;
    this.onMessage = (event) => {
      if (event.source !== this.frame?.contentWindow || !event.data || !this.waiting) return;
      const { resolve, reject, timer } = this.waiting;
      this.waiting = null;
      clearTimeout(timer);
      if (event.data.error !== undefined) reject(new Error(String(event.data.error).slice(0, 300)));
      else resolve(event.data);
    };
    addEventListener("message", this.onMessage);
  }

  ask(message, limit = 3000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.stop();
        reject(new Error("It took too long, so it was stopped."));
      }, limit);
      this.waiting = { resolve, reject, timer };
      if (message) this.frame.contentWindow.postMessage(message, "*");
    });
  }

  async load(code) {
    this.frame = document.createElement("iframe");
    this.frame.hidden = true;
    this.frame.setAttribute("sandbox", "allow-scripts");
    this.frame.srcdoc = Sandbox.PAGE;
    const ready = this.ask(null, 8000);
    document.body.append(this.frame);
    await ready;
    this.frame.contentWindow.postMessage({ start: Sandbox.WORKER }, "*");
    const { about } = await this.ask({ code });
    return cleanDefinition(about);
  }

  async run(bars, inputs) { return (await this.ask({ bars, inputs })).values; }

  stop() {
    removeEventListener("message", this.onMessage);
    if (this.waiting) clearTimeout(this.waiting.timer);
    this.waiting = null;
    this.frame?.remove();
    this.frame = null;
  }
}

const isColor = (text) => typeof text === "string" && /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(text);

// Never trust what an uploaded file says about itself: keep only what we expect.
function cleanDefinition(about) {
  const result = { name: String(about?.name || "Custom indicator").slice(0, 60), overlay: about?.overlay !== false, inputs: {}, plots: {}, levels: [] };
  for (const [key, value] of Object.entries(about?.inputs || {}).slice(0, 20)) {
    if (["number", "boolean", "string"].includes(typeof value)) result.inputs[key.slice(0, 40)] = value;
  }
  for (const [key, plot] of Object.entries(about?.plots || {}).slice(0, 12)) {
    result.plots[key.slice(0, 40)] = {
      type: ["line", "histogram", "dots"].includes(plot?.type) ? plot.type : "line",
      color: isColor(plot?.color) ? plot.color.slice(0, 7) : C.gold,
      width: Math.min(4, Math.max(1, Math.round(Number(plot?.width)) || 2)),
    };
  }
  if (!Object.keys(result.plots).length) throw new Error("The indicator needs at least one plot.");
  if (Array.isArray(about?.levels)) result.levels = about.levels.map(Number).filter(Number.isFinite).slice(0, 8);
  return result;
}

const Scripts = {
  KEY: "chart-duel-scripts",
  MAX_SIZE: 100000,
  all() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      return Array.isArray(saved) ? saved.filter((s) => s && typeof s.code === "string" && s.id) : [];
    } catch { return []; }
  },
  write(list) {
    try { localStorage.setItem(this.KEY, JSON.stringify(list)); } catch { throw new Error("This browser has no room left to save it."); }
  },
  // Test-runs the code on made-up bars before saving it.
  async save(code, id = null) {
    if (code.length > this.MAX_SIZE) throw new Error("That file is too big. The limit is 100 KB.");
    if (/\/\/\s*@version\s*=|^\s*(indicator|study|strategy)\s*\(\s*(title\s*=\s*)?["']/m.test(code)) {
      throw new Error("This is a TradingView Pine Script. Pine only runs on TradingView, so it needs rewriting in the format shown here.");
    }
    const sandbox = new Sandbox();
    try {
      const definition = await sandbox.load(code);
      const sample = Array.from({ length: 300 }, (_, i) => {
        const close = 100 + Math.sin(i / 9) * 8;
        return { time: i * 60, open: close - 0.5, high: close + 1, low: close - 1, close, volume: 100 + i };
      });
      checkValues(definition, await sandbox.run(columns(sample), definition.inputs), sample.length);
      const list = this.all();
      const script = { id: id || `s${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`, name: definition.name, code };
      const at = list.findIndex((s) => s.id === script.id);
      if (at >= 0) list[at] = script;
      else if (list.length >= 30) throw new Error("You can save up to 30 scripts. Delete one first.");
      else list.push(script);
      this.write(list);
      return script;
    } finally { sandbox.stop(); }
  },
  remove(id) { this.write(this.all().filter((s) => s.id !== id)); },
};

function columns(bars) {
  const pick = (fn) => bars.map(fn);
  return {
    time: pick((b) => b.time), open: pick((b) => b.open), high: pick((b) => b.high), low: pick((b) => b.low),
    close: pick((b) => b.close), volume: pick((b) => b.volume),
    hl2: pick((b) => (b.high + b.low) / 2), hlc3: pick((b) => (b.high + b.low + b.close) / 3),
  };
}

function checkValues(definition, values, length) {
  for (const key of Object.keys(definition.plots)) {
    if (!Array.isArray(values?.[key])) throw new Error(`calculate didn't return a list for "${key}".`);
    if (values[key].length !== length) throw new Error(`The "${key}" list must have one value for each bar.`);
  }
}

// ---------- Drawing them on the chart ----------

class Indicators {
  constructor(view, onChange) {
    this.view = view;
    this.onChange = onChange;
    this.list = [];
    this.columns = columns(view.bars);
  }

  async add(source, saved = {}) {
    const script = BUILT_IN[source] ? null : Scripts.all().find((s) => s.id === source);
    if (!BUILT_IN[source] && !script) return;
    const item = { source, hidden: !!saved.hidden, series: {}, error: "", busy: false };
    let definition = BUILT_IN[source];
    if (script) {
      item.sandbox = new Sandbox();
      item.definition = { name: script.name, inputs: {}, plots: {}, levels: [] };
      this.list.push(item);
      try { definition = await item.sandbox.load(script.code); } catch (error) { item.error = error.message; }
      if (!this.list.includes(item)) return; // removed while loading
      if (item.error) { this.onChange(); return; }
    } else this.list.push(item);

    item.definition = definition;
    item.inputs = { ...definition.inputs };
    for (const key of Object.keys(item.inputs)) {
      if (typeof saved.inputs?.[key] === typeof item.inputs[key]) item.inputs[key] = saved.inputs[key];
    }
    item.colors = {};
    for (const [key, plot] of Object.entries(definition.plots)) {
      item.colors[key] = isColor(saved.colors?.[key]) ? saved.colors[key] : plot.color;
    }
    this.build(item);
    this.columns = columns(this.view.bars); // the timeframe may have changed
    this.update(item, true);
    this.onChange();
  }

  build(item) {
    const { definition, colors } = item;
    const LC = LightweightCharts;
    const pane = definition.overlay ? 0 : this.view.chart.panes().length;
    for (const [key, plot] of Object.entries(definition.plots)) {
      const common = {
        color: colors[key], priceLineVisible: false, visible: !item.hidden,
        // Values drawn on the price would give the price away, so only
        // indicators in their own panel show numbers.
        lastValueVisible: !definition.overlay,
        priceFormat: definition.overlay ? { type: "custom", minMove: 0.25, formatter: () => "" }
          : { type: "custom", minMove: 0.01, formatter: compactNumber },
      };
      item.series[key] = plot.type === "histogram"
        ? this.view.chart.addSeries(LC.HistogramSeries, common, pane)
        : this.view.chart.addSeries(LC.LineSeries, {
          ...common, lineWidth: plot.width || 2, crosshairMarkerVisible: false,
          lineVisible: plot.type !== "dots", pointMarkersVisible: plot.type === "dots", pointMarkersRadius: 1.5,
        }, pane);
    }
    const first = Object.values(item.series)[0];
    for (const level of definition.levels || []) {
      first.createPriceLine({ price: level, color: this.view.theme.text, lineWidth: 1, lineStyle: LC.LineStyle.Dotted, axisLabelVisible: false });
    }
    this.sizePanes();
  }

  sizePanes() {
    const panes = this.view.chart.panes();
    panes.forEach((pane, i) => pane.setStretchFactor(i === 0 ? Math.max(3, panes.length * 1.2) : 1));
  }

  async update(item, everything) {
    if (!item.inputs || item.error) return;
    const { view } = this;
    const bars = view.bars, size = view.size;
    if (!item.sandbox) {
      this.paint(item, BUILT_IN[item.source].calculate({ ...this.columns, inputs: item.inputs, ta: TA }), bars, everything);
      return;
    }
    // Uploaded code answers later. Skip ticks while it works, then catch up.
    if (item.busy) { item.again = true; return; }
    item.busy = true;
    const count = bars.length;
    try {
      const values = await item.sandbox.run(this.columns, item.inputs);
      if (!this.list.includes(item)) return;
      checkValues(item.definition, values, count);
      if (view.bars === bars && view.size === size) this.paint(item, values, bars.slice(0, count), true);
    } catch (error) {
      if (!this.list.includes(item)) return;
      item.error = error.message;
      item.sandbox.stop();
      this.onChange();
    }
    item.busy = false;
    if (item.again) { item.again = false; setTimeout(() => this.list.includes(item) && this.update(item, true), 200); }
  }

  paint(item, values, bars, everything) {
    for (const [key, series] of Object.entries(item.series)) {
      const point = (i) => {
        const value = values[key][i];
        const time = bars[i].time;
        if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 1e13) return { time };
        const color = values.colors?.[key]?.[i];
        return isColor(color) ? { time, value, color } : { time, value };
      };
      if (everything) series.setData(bars.map((_, i) => point(i)));
      else series.update(point(bars.length - 1));
    }
  }

  tick(everything = false) {
    if (!this.list.length) return;
    this.columns = columns(this.view.bars);
    for (const item of this.list) this.update(item, everything);
  }

  setHidden(item, hidden) {
    item.hidden = hidden;
    for (const series of Object.values(item.series)) series.applyOptions({ visible: !hidden });
    this.onChange();
  }
  change(item, inputs, colors) {
    item.inputs = inputs;
    item.colors = colors;
    for (const [key, series] of Object.entries(item.series)) series.applyOptions({ color: colors[key] });
    this.update(item, true);
    this.onChange();
  }
  remove(item) {
    this.list = this.list.filter((other) => other !== item);
    item.sandbox?.stop();
    for (const series of Object.values(item.series)) this.view.chart.removeSeries(series);
    this.sizePanes();
    this.onChange();
  }
  save() {
    return this.list.map(({ source, inputs, colors, hidden }) => ({ source, inputs, colors, hidden }));
  }
  destroy() { for (const item of this.list) item.sandbox?.stop(); this.list = []; }
}

function compactNumber(value) {
  const size = Math.abs(value);
  if (size >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (size >= 1e4) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(size >= 1000 ? 0 : 2);
}
