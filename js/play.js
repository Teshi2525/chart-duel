// The Play page: lobby, live chart, trade buttons and result.
const STAKES = [5, 10, 25, 50, 100];
const LENGTHS = [1, 3, 5]; // minutes
const EMA_LENGTH = 20;

const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("stakes", "stake", STAKES, 10, (v) => `$${v}`);
addChoices("lengths", "length", LENGTHS, 3, (v) => `${v} min`);

function showOnly(id) {
  for (const section of ["lobby", "match", "result"]) $(section).hidden = section !== id;
}

// ---------- Chart ----------

function chartColors() {
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  return { bg: color("--bg"), text: color("--muted"), grid: color("--surface"),
           up: color("--up"), down: color("--down"), accent: color("--accent") };
}

function applyColors() {
  if (!match) return;
  const c = chartColors();
  match.chart.applyOptions({
    layout: { background: { color: c.bg }, textColor: c.text },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
  });
  match.series.applyOptions({
    upColor: c.up, downColor: c.down, wickUpColor: c.up, wickDownColor: c.down, borderVisible: false,
  });
  match.ema.applyOptions({ color: c.accent });
  for (const line of match.lines) line.applyOptions({ color: c.accent });
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyColors);

function makeChart() {
  // Price and date are hidden everywhere, so nobody can recognize the chart.
  const chart = LightweightCharts.createChart($("chart"), {
    autoSize: true,
    rightPriceScale: { visible: false },
    timeScale: { visible: false, rightOffset: 6, barSpacing: 8 },
    crosshair: {
      mode: LightweightCharts.CrosshairMode.Normal,
      vertLine: { labelVisible: false },
      horzLine: { labelVisible: false },
    },
  });
  const quiet = { lastValueVisible: false, priceLineVisible: false };
  return {
    chart,
    series: chart.addCandlestickSeries(quiet),
    ema: chart.addLineSeries({ ...quiet, lineWidth: 2, visible: false, crosshairMarkerVisible: false }),
  };
}

function emaPoint(candle) {
  // Each candle's average builds on the finished average before it.
  if (candle.time !== match.emaTime) {
    match.emaBefore = match.emaNow;
    match.emaTime = candle.time;
  }
  const k = 2 / (EMA_LENGTH + 1);
  const before = match.emaBefore ?? candle.close;
  match.emaNow = before + (candle.close - before) * k;
  return { time: candle.time, value: match.emaNow };
}

// ---------- Match ----------

$("lobby-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const stake = Number(form.get("stake"));
  const minutes = Number(form.get("length"));
  const error = $("lobby-error");
  error.textContent = "";
  if (!window.LightweightCharts) {
    error.textContent = "The chart didn't load. Check your internet connection and refresh the page.";
  } else if (Wallet.read().balance < stake) {
    error.textContent = "You don't have enough demo credits. Pick a smaller stake, or reset your wallet on the Wallet page.";
  } else {
    startMatch(stake, minutes);
  }
});

function startMatch(stake, minutes) {
  showOnly("match");
  Wallet.change(-stake);
  const now = Date.now();
  match = {
    ...makeChart(),
    market: new Market(crypto.getRandomValues(new Uint32Array(1))[0]),
    me: new Trader(), bot: new Bot(),
    stake, started: now, ends: now + minutes * 60000, played: 0,
    totalTicks: (minutes * 60000) / TICK_MS, lines: [], entryLine: null,
  };
  match.series.setData(match.market.candles);
  match.ema.setData(match.market.candles.map(emaPoint));
  setTool("tool-ema", false);
  setDrawing(false);
  applyColors();
  updateTrade();
  updateScores();
  match.timer = setInterval(step, TICK_MS);
  $("buy").focus({ preventScroll: true });
}

function step() {
  // Browsers slow down background tabs, so catch up using the real clock.
  const due = Math.min(match.totalTicks, Math.floor((Date.now() - match.started) / TICK_MS));
  while (match.played < due) {
    const candle = match.market.tick();
    match.bot.think(match.market);
    match.series.update(candle);
    match.ema.update(emaPoint(candle));
    match.played++;
  }
  updateScores();
  if (match.played >= match.totalTicks) endMatch();
}

function updateScores() {
  const { market, me, bot } = match;
  for (const [id, trader] of [["my-pnl", me], ["their-pnl", bot]]) {
    const total = trader.total(market.price);
    $(id).textContent = money(total, true);
    $(id).className = `number ${total > 0 ? "up" : total < 0 ? "down" : ""}`;
  }
  const seconds = Math.max(0, Math.ceil((match.ends - Date.now()) / 1000));
  $("clock").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function trade(side) {
  if (!match || match.me.side === side) return;
  match.me.go(side, match.market.price);
  updateTrade();
  updateScores();
}

function updateTrade() {
  const { me, series } = match;
  if (match.entryLine) series.removePriceLine(match.entryLine);
  match.entryLine = null;
  if (me.side) {
    const c = chartColors();
    match.entryLine = series.createPriceLine({
      price: me.entry, color: me.side > 0 ? c.up : c.down, lineWidth: 2,
      lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: false,
    });
  }
  $("position").textContent = me.side > 0 ? "Long 1 contract" : me.side < 0 ? "Short 1 contract" : "No open trade";
  $("buy").disabled = me.side > 0;
  $("sell").disabled = me.side < 0;
  $("close").disabled = me.side === 0;
}

function endMatch() {
  clearInterval(match.timer);
  const { me, bot, market, stake, chart } = match;
  const mine = me.total(market.price);
  const theirs = bot.total(market.price);
  const result = mine > theirs ? "Won" : mine < theirs ? "Lost" : "Tied";
  const payout = { Won: stake * 2, Tied: stake, Lost: 0 }[result];
  if (payout) Wallet.change(payout);
  Wallet.record({ result, stake, mine, theirs, change: payout - stake });
  chart.remove();
  match = null;

  $("result-title").textContent = { Won: "You won", Lost: "You lost", Tied: "It's a tie" }[result];
  $("result-text").textContent =
    `You finished at ${money(mine, true)} and the bot at ${money(theirs, true)}. ` +
    { Won: `You take the ${money(stake * 2)} pot.`, Lost: `Your ${money(stake)} stake goes to the bot.`,
      Tied: `Your ${money(stake)} stake is returned.` }[result];
  showOnly("result");
  $("result-title").focus();
}

// ---------- Buttons and keys ----------

$("buy").addEventListener("click", () => trade(1));
$("sell").addEventListener("click", () => trade(-1));
$("close").addEventListener("click", () => trade(0));
$("again").addEventListener("click", () => showOnly("lobby"));

document.addEventListener("keydown", (event) => {
  if (!match || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  const side = { b: 1, s: -1, c: 0 }[event.key.toLowerCase()];
  if (side !== undefined) trade(side);
});

function setTool(id, on) { $(id).setAttribute("aria-pressed", String(on)); }
const isOn = (id) => $(id).getAttribute("aria-pressed") === "true";

$("tool-ema").addEventListener("click", () => {
  const on = !isOn("tool-ema");
  setTool("tool-ema", on);
  match.ema.applyOptions({ visible: on });
});

function setDrawing(on) {
  setTool("tool-line", on);
  $("chart").classList.toggle("drawing", on);
}
$("tool-line").addEventListener("click", () => setDrawing(!isOn("tool-line")));
$("chart").addEventListener("click", (event) => {
  if (!match || !isOn("tool-line")) return;
  const price = match.series.coordinateToPrice(event.clientY - $("chart").getBoundingClientRect().top);
  if (price === null) return;
  match.lines.push(match.series.createPriceLine({
    price, color: chartColors().accent, lineWidth: 1, axisLabelVisible: false,
  }));
  setDrawing(false);
});
$("tool-clear").addEventListener("click", () => {
  for (const line of match.lines) match.series.removePriceLine(line);
  match.lines = [];
});
$("tool-fit").addEventListener("click", () => {
  match.chart.timeScale().resetTimeScale();
  match.chart.priceScale("right").applyOptions({ autoScale: true });
});

window.addEventListener("beforeunload", (event) => {
  if (match) event.preventDefault(); // "Leave site?" while a stake is in play
});
