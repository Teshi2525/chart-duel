// The price chart: candles, timeframes and colors. Indicators and drawings
// are separate files that sit on top of this one.
const THEMES = {
  // "edge" outlines each candle. In Grey, rising candles are hollow.
  grey: { label: "Grey", bg: "#626262", up: "#626262", down: "#000000", edge: "#000000", ink: "#000000", text: "#f0f0f0", grid: "#6e6e6e" },
  dark: { label: "Dark", bg: "#101318", up: "#22ab94", down: "#f7525f", edge: null, ink: "#d6dbe6", text: "#b9c0ce", grid: "#1e232c" },
  light: { label: "Light", bg: "#ffffff", up: "#089981", down: "#e0293b", edge: null, ink: "#1b1f2a", text: "#444b5a", grid: "#eceff4" },
};
const CHART_TYPES = { candles: "Candles", bars: "Bars", line: "Line", area: "Area" };

// The visitor's chart setup, remembered between matches.
const Layout = {
  KEY: "chart-duel-layout",
  data: { timeframe: "15s", type: "candles", theme: "grey", colors: {}, grid: false, quantity: 1, indicators: [] },
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (saved && typeof saved === "object") Object.assign(this.data, saved);
    } catch { /* use the defaults */ }
    const d = this.data;
    if (!TIMEFRAMES.some(([name]) => name === d.timeframe)) d.timeframe = "15s";
    if (!CHART_TYPES[d.type]) d.type = "candles";
    if (!THEMES[d.theme]) d.theme = "grey";
    if (!Array.isArray(d.indicators)) d.indicators = [];
    if (!d.colors || typeof d.colors !== "object") d.colors = {};
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
  },
};

class ChartView {
  constructor(box, market) {
    this.box = box;
    this.market = market;
    this.entryLine = null;
    this.trader = null;
    this.chart = LightweightCharts.createChart(box, {
      autoSize: true,
      // The price scale stays for dragging to stretch the chart, but its
      // labels are blank so the price is never shown.
      rightPriceScale: { minimumWidth: 44, borderVisible: false },
      timeScale: { visible: false, rightOffset: 12, barSpacing: 5, minBarSpacing: 0.5 },
      crosshair: {
        mode: LightweightCharts.CrosshairMode.Normal,
        vertLine: { labelVisible: false },
        horzLine: { labelVisible: false },
      },
    });
    this.setTimeframe(Layout.data.timeframe);
  }

  get theme() { return { ...THEMES[Layout.data.theme], ...Layout.data.colors }; }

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
        background: { color: t.bg }, textColor: t.text,
        panes: { separatorColor: "#00000055", separatorHoverColor: "#00000033" },
      },
      grid: { vertLines: { visible: Layout.data.grid, color: t.grid }, horzLines: { visible: Layout.data.grid, color: t.grid } },
      crosshair: { vertLine: { color: t.ink }, horzLine: { color: t.ink } },
    });
    const common = {
      priceFormat: { type: "custom", minMove: 0.25, formatter: () => "" },
      lastValueVisible: false, priceLineColor: t.text, priceLineStyle: LC.LineStyle.Dotted,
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
    this.series.setData(this.bars.map((b) => this.point(b)));
    this.entryLine = null;
    if (old) this.chart.removeSeries(old);
    this.showPosition(this.trader);
  }

  addTick(second) {
    mergeBar(this.bars, this.size, second);
    this.series.update(this.point(this.bars[this.bars.length - 1]));
  }

  showPosition(trader) {
    this.trader = trader;
    if (this.entryLine) this.series.removePriceLine(this.entryLine);
    this.entryLine = trader?.position ? this.series.createPriceLine({
      price: trader.average, color: trader.position > 0 ? "#2f55ff" : "#f5334f", lineWidth: 2,
      lineStyle: LightweightCharts.LineStyle.Solid, axisLabelVisible: false,
    }) : null;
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
Layout.load();
