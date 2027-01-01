// The price chart: candles, timeframes and colors. Indicators and drawings
// are separate files that sit on top of this one.
const THEMES = {
  // "scene" is a painted background from scenes.js, with the chart drawn on top.
  space: { label: "Deep space", scene: "space", bg: "#0e1124", up: "#9fe0d2", down: "#f2917f", edge: null, ink: "#eef0ff", text: "#d7dcf5", grid: "#ffffff1c" },
  ink: { label: "Yin Yang", scene: "ink", bg: "#0d0b0a", up: "#f3ead8", down: "#c98f3a", edge: null, ink: "#f3ead8", text: "#e0d3bb", grid: "#ffffff18" },
  samurai: { label: "Red samurai", scene: "samurai", bg: "#160607", up: "#f7e6c6", down: "#ff4a3a", edge: null, ink: "#fff0dc", text: "#f0d9c4", grid: "#ffffff1c" },
  wallstreet: { label: "Wall Street", scene: "wallstreet", bg: "#07111b", up: "#66dd9b", down: "#ff7a6b", edge: null, ink: "#f5f1e4", text: "#dfe5e6", grid: "#ffffff1c" },
  anime: { label: "Anime nights", scene: "anime", bg: "#17103a", up: "#8ff2e4", down: "#ff8ab6", edge: null, ink: "#fff3f8", text: "#eadcf7", grid: "#ffffff20" },
  pirate: { label: "High seas", scene: "pirate", bg: "#05202c", up: "#8ff5d2", down: "#ff8a5f", edge: null, ink: "#fff8ea", text: "#e8f2ee", grid: "#ffffff22" },
  picture: { label: "My picture", scene: "picture", bg: "#111318", up: "#8ff0c4", down: "#ff8d80", edge: null, ink: "#ffffff", text: "#eceff5", grid: "#ffffff20" },
  // "edge" outlines each candle. In Grey, rising candles are hollow.
  grey: { label: "Plain grey", bg: "#626262", up: "#626262", down: "#000000", edge: "#000000", ink: "#000000", text: "#f0f0f0", grid: "#6e6e6e" },
  dark: { label: "Plain dark", bg: "#101318", up: "#22ab94", down: "#f7525f", edge: null, ink: "#d6dbe6", text: "#b9c0ce", grid: "#1e232c" },
  light: { label: "Plain light", bg: "#ffffff", up: "#089981", down: "#e0293b", edge: null, ink: "#1b1f2a", text: "#444b5a", grid: "#eceff4" },
};
// The backgrounds to offer. "My picture" appears once there is one.
const backgrounds = () => Object.entries(THEMES).filter(([id]) => canUse(id) && (id !== "picture" || Look.picture()));
// A theme's picture comes with the theme. The astronaut and the koi are free.
function canUse(id) { return ["space", "ink", "picture", "grey", "dark", "light"].includes(id) || Pass.hasTheme(id); }
// Switches the whole site to an unlocked theme, chart background included.
function wearTheme(id) {
  Look.data.theme = id;
  Look.save();
  Layout.data.theme = Look.THEMES[id].chart;
  Layout.data.colors = {};
  Layout.save();
}
const CHART_TYPES = { candles: "Candles", bars: "Bars", line: "Line", area: "Area" };

const EMOJI = ["🚀", "🔥", "💰", "🎯", "⚠️", "❌", "✅", "⬆️", "⬇️", "😂", "😱", "🐂", "🐻", "👀", "⭐", "💎"];

// The visitor's own setup, remembered in this browser.
const Layout = {
  KEY: "chart-duel-layout",
  VERSION: 2,
  fresh: () => ({
    version: 2, timeframe: "15s", type: "candles", theme: "space", colors: {}, grid: false, quantity: 1, indicators: [],
    tools: {
      favorites: ["horizontalRay", "fib", "trend", "vertical", "priceRange", "rectangle", "horizontal", "brush", "long", "short", "text", "profile", "path"],
      color: null, width: 2, dashed: false, magnet: false, stay: false, allTimeframes: true,
      fib: [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1], ratio: 2, emoji: "🚀",
    },
    fee: 10, pace: "live", market: "nas",
  }),
  data: null,
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.KEY)); } catch { /* use the defaults */ }
    this.data = this.clean(saved);
  },
  // Anything missing or damaged falls back to the default.
  clean(saved) {
    const d = this.fresh();
    if (!saved || typeof saved !== "object") return d;
    const isHex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
    if (TIMEFRAMES.some(([name]) => name === saved.timeframe)) d.timeframe = saved.timeframe;
    if (CHART_TYPES[saved.type]) d.type = saved.type;
    if (Object.hasOwn(THEMES, saved.theme) && canUse(saved.theme)) d.theme = saved.theme;
    // Plain grey was the default in version 1. Anyone still on it moves to the new one.
    if (saved.version !== this.VERSION && saved.theme === "grey" && !Object.keys(saved.colors ?? {}).length) d.theme = "space";
    for (const key of ["bg", "up", "down"]) if (isHex(saved.colors?.[key])) d.colors[key] = saved.colors[key];
    d.grid = !!saved.grid;
    if (saved.quantity >= 1 && saved.quantity <= MAX_POSITION) d.quantity = Math.round(saved.quantity);
    if (Array.isArray(saved.indicators)) d.indicators = saved.indicators;
    const fee = saved.fee ?? saved.stake; // its old name
    if (FEES.includes(fee)) d.fee = fee;
    if (Object.hasOwn(PACES, saved.pace)) d.pace = saved.pace;
    if (Object.hasOwn(MARKETS, saved.market)) d.market = saved.market;
    const t = saved.tools, own = d.tools;
    if (t && typeof t === "object") {
      if (Array.isArray(t.favorites)) own.favorites = [...new Set(t.favorites)].filter((id) => Object.hasOwn(TOOLS, id));
      if (isHex(t.color)) own.color = t.color;
      if ([1, 2, 3, 4].includes(t.width)) own.width = t.width;
      for (const key of ["dashed", "magnet", "stay", "allTimeframes"]) if (typeof t[key] === "boolean") own[key] = t[key];
      if (Array.isArray(t.fib) && t.fib.length && t.fib.every(Number.isFinite)) own.fib = t.fib.slice(0, 16);
      if (t.ratio >= 0.1 && t.ratio <= 50) own.ratio = t.ratio;
      if (EMOJI.includes(t.emoji)) own.emoji = t.emoji;
    }
    return d;
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
  },
};

// Named setups people can switch between. Starters come with the site.
const STARTERS = [
  { id: "starter-clean", name: "Clean slate", starter: true, data: { timeframe: "15s", type: "candles", theme: "space", colors: {}, grid: false, indicators: [] } },
  { id: "starter-trend", name: "Trend rider", starter: true, data: { timeframe: "15s", type: "candles", theme: "dark", colors: {}, grid: false, indicators: [{ source: "ribbon" }, { source: "vwap" }, { source: "volume" }] } },
  { id: "starter-momentum", name: "Momentum", starter: true, data: { timeframe: "15s", type: "candles", theme: "grey", colors: {}, grid: false, indicators: [{ source: "ema" }, { source: "rsi" }, { source: "macd" }] } },
  { id: "starter-range", name: "Range hunter", starter: true, data: { timeframe: "30s", type: "candles", theme: "light", colors: {}, grid: true, indicators: [{ source: "bollinger" }, { source: "stochastic" }] } },
];
const Presets = {
  KEY: "dualtrading-presets",
  PARTS: ["timeframe", "type", "theme", "colors", "grid", "quantity", "tools", "indicators"],
  mine() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      return Array.isArray(saved) ? saved.filter((p) => p && p.id && typeof p.name === "string" && p.data) : [];
    } catch { return []; }
  },
  all() { return [...this.mine(), ...STARTERS]; },
  write(list) {
    try { localStorage.setItem(this.KEY, JSON.stringify(list)); } catch { throw new Error("This browser has no room left to save it."); }
  },
  snapshot() { return JSON.parse(JSON.stringify(Object.fromEntries(this.PARTS.map((key) => [key, Layout.data[key]])))); },
  // Saves the setup in use. The same name replaces the old one.
  save(name) {
    const title = name.trim().slice(0, 40);
    if (!title) throw new Error("Give the preset a name first.");
    const list = this.mine();
    const old = list.find((p) => p.name.toLowerCase() === title.toLowerCase());
    if (old) old.data = this.snapshot();
    else if (list.length >= 20) throw new Error("You can keep up to 20 presets. Delete one first.");
    else list.unshift({ id: `p${Date.now().toString(36)}`, name: title, data: this.snapshot() });
    this.write(list);
    return old ? "replaced" : "saved";
  },
  remove(id) { this.write(this.mine().filter((p) => p.id !== id)); },
  use(preset) {
    Layout.data = Layout.clean({ ...Layout.data, ...JSON.parse(JSON.stringify(preset.data)) });
    Layout.save();
  },
};

// The day or the time of a bar, in New York.
const newYorkDay = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
const newYorkMinute = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit", minute: "2-digit" });
const newYorkLabel = (time, day = false) => (day ? newYorkDay : newYorkMinute).format(time * 1000);

class ChartView {
  constructor(box, market) {
    this.box = box;
    this.market = market;
    this.chart = LightweightCharts.createChart(box, {
      autoSize: true,
      // On the made-up chart the price scale stays for dragging to stretch the
      // chart, but its labels are blank so nobody takes them for a real price.
      rightPriceScale: { minimumWidth: 44, borderVisible: false },
      timeScale: { visible: !!market.live, timeVisible: true, borderVisible: false, rightOffset: 12, barSpacing: 5, minBarSpacing: 0.5, tickMarkFormatter: (time, kind) => newYorkLabel(time, kind < 3) },
      localization: { timeFormatter: (time) => `${newYorkLabel(time, true)}, ${newYorkLabel(time)}` },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal,
        vertLine: { labelVisible: !!market.live },
        horzLine: { labelVisible: !!market.live },
      },
    });
    this.setTimeframe(Layout.data.timeframe);
  }

  // Choosing a background color covers the scene with it.
  get theme() {
    const { theme, colors } = Layout.data;
    return { ...THEMES[theme], ...colors, scene: colors.bg ? null : THEMES[theme].scene ?? null };
  }

  setTimeframe(name) {
    this.size = TIMEFRAMES.find(([label]) => label === name)[1];
    this.bars = this.market.bars(this.size);
    if (this.series) this.series.setData(this.bars.map((b) => this.point(b)));
    else this.restyle();
  }

  point(bar) {
    return ["line", "area"].includes(Layout.data.type) ? { time: bar.time, value: bar.close } : bar;
  }

  // Applies the chosen type and colors.
  restyle() {
    const t = this.theme;
    const LC = LightweightCharts;
    this.chart.applyOptions({
      layout: {
        background: { color: t.scene ? "transparent" : t.bg }, textColor: t.text,
        panes: { separatorColor: "#00000055", separatorHoverColor: "#00000033" },
      },
      grid: { vertLines: { visible: Layout.data.grid, color: t.grid }, horzLines: { visible: Layout.data.grid, color: t.grid } },
      crosshair: { vertLine: { color: t.ink }, horzLine: { color: t.ink } },
    });
    const common = {
      priceFormat: { type: "custom", minMove: 0.25, formatter: this.market.live ? (price) => price.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : () => "" },
      lastValueVisible: !!this.market.live, priceLineColor: t.text, priceLineStyle: LC.LineStyle.Dotted,
    };
    const edge = Layout.data.colors.up || Layout.data.colors.down ? null : t.edge;
    const [kind, style] = {
      candles: [LC.CandlestickSeries, {
        upColor: t.up, downColor: t.down,
        borderUpColor: edge ?? t.up, borderDownColor: edge ?? t.down, wickUpColor: edge ?? t.up, wickDownColor: edge ?? t.down,
      }],
      bars: [LC.BarSeries, { upColor: edge ?? t.up, downColor: edge ?? t.down, thinBars: true }],
      line: [LC.LineSeries, { color: t.ink, lineWidth: 2 }],
      area: [LC.AreaSeries, { lineColor: t.ink, topColor: `${t.ink}55`, bottomColor: `${t.ink}05`, lineWidth: 2 }],
    }[Layout.data.type];

    // Add the new series before removing the old one so the pane never empties.
    const old = this.series;
    this.series = this.chart.addSeries(kind, { ...common, ...style }, 0);
    this.series.setSeriesOrder?.(0);
    if (old) this.chart.removeSeries(old);
    // Fill it only now. With both series holding data, the chart library can
    // lose track of the bars and squash them against the edge.
    this.series.setData(this.bars.map((b) => this.point(b)));
  }

  addTick(second) {
    mergeBar(this.bars, this.size, second);
    this.series.update(this.point(this.bars[this.bars.length - 1]));
  }

  resetView() {
    this.chart.timeScale().resetTimeScale();
    this.chart.timeScale().scrollToRealTime();
    this.chart.priceScale("right").applyOptions({ autoScale: true });
  }

  // ---------- Screen position <-> market time and price ----------
  // Times are market seconds, so a drawing stays put when the timeframe changes.

  measure() {
    const scale = this.chart.timeScale();
    const start = scale.logicalToCoordinate(0);
    this.startX = start;
    this.spacing = (scale.logicalToCoordinate(1000) - start) / 1000;
    return start !== null && this.spacing > 0;
  }
  xOf(time, exact = false) {
    const index = (time - this.bars[0].time) / this.size;
    return this.startX + (exact ? index : Math.floor(index + 1e-6)) * this.spacing;
  }
  timeAt(x, exact = false) {
    const index = (x - this.startX) / this.spacing;
    return this.bars[0].time + (exact ? index : Math.round(index)) * this.size;
  }
  indexOf(time) { return Math.floor((time - this.bars[0].time) / this.size + 1e-6); }
  yOf(price) { return this.series.priceToCoordinate(price); }
  priceAt(y) { return this.series.coordinateToPrice(y); }
  // timeScale().width() is 0 while the date axis is hidden, so ask the panel.
  get width() { return this.chart.paneSize(0).width; }
  get height() { return this.chart.panes()[0].getHeight(); }

  destroy() { this.chart.remove(); }
}
