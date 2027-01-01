// Real prices, as they happen, from Hyperliquid's public feed. It needs no key.
// The price is the middle between the best buyer and the best seller. NAS100
// there is a contract that follows the Nasdaq 100, not the index itself.
//
// The website and the server both use this file, so it can't touch the page.

// One live market. It can stand in for the made-up Market in market.js.
class LiveMarket {
  constructor(id) {
    Object.assign(this, { id, live: true, label: MARKETS[id].label, price: null, heard: 0, ready: false, mending: false });
    // Every list has no gaps, so a bar can be found by its time.
    this.seconds = []; // only since this page connected. Nobody publishes older ones
    this.minutes = [];
    this.hours = [];
    // Each can have price(bar), gap(minutes) and mended().
    this.listeners = new Set();
  }
  tell(what, ...news) { for (const listener of [...this.listeners]) listener[what]?.(...news); }

  // Whether the price can be traded on right now.
  ok(now) { return this.ready && !this.mending && now - this.heard < Live.STALE; }
  get last() { return this.seconds.at(-1)?.time ?? 0; }

  // Adds a new price, filling any quiet seconds before it.
  take(price, time, volume = 0) {
    const second = Math.max(this.last, Math.floor(time / 1000));
    this.quiet(second - 1);
    this.price = price;
    this.add({ time: second, open: price, high: price, low: price, close: price, volume });
  }
  // Nothing has changed up to this second.
  quiet(second) {
    if (!this.last) return;
    const { price } = this;
    while (this.last < second) this.add({ time: this.last + 1, open: price, high: price, low: price, close: price, volume: 0 });
  }
  add(bar) {
    mergeBar(this.seconds, 1, bar);
    mergeBar(this.minutes, 60, bar);
    mergeBar(this.hours, 3600, bar);
    if (this.seconds.length > 40000) this.seconds.splice(0, 10000);
    this.tell("price", bar);
  }
  // The price at the end of this second, or the closest we know.
  closeAt(time) {
    for (const [list, size] of [[this.seconds, 1], [this.minutes, 60]]) {
      if (!list.length || time < list[0].time) continue;
      return list[Math.min(list.length - 1, Math.floor((time - list[0].time) / size))].close;
    }
    return this.minutes[0]?.open ?? this.price;
  }
  bars(size) {
    const source = size < 60 ? this.seconds : size < 3600 ? this.minutes : this.hours;
    const result = [];
    for (const bar of source) mergeBar(result, size, bar);
    return result.slice(-MAX_BARS);
  }

  // Starts again from minute and hour bars, when we connect or after a gap.
  load(minutes, hours, price, now) {
    const missed = this.minutes.length ? minutes.filter((bar) => bar.time >= this.minutes.at(-1).time) : [];
    this.minutes = minutes;
    this.hours = hours;
    this.price = price;
    const time = Math.floor(now / 1000);
    this.seconds = [{ time, open: price, high: price, low: price, close: price, volume: 0 }];
    for (const [list, size] of [[minutes, 60], [hours, 3600]]) {
      LiveMarket.stretch(list, size, time);
      mergeBar(list, size, { ...this.seconds[0] });
    }
    this.ready = true;
    this.mending = false;
    if (missed.length) this.tell("gap", missed);
    this.tell("mended");
  }
  // The prices a missed minute went through, as far as we can tell: to the nearer
  // end of it first. The first one was partly seen already, so only its end is
  // news. Nothing after ends counts.
  static path(bar, first, ends) {
    if (bar.time * 1000 >= ends) return [];
    const whole = (bar.time + 60) * 1000 <= ends, { open, high, low, close } = bar;
    if (first) return whole ? [close] : [];
    return !whole ? [open] : close >= open ? [open, low, high, close] : [open, high, low, close];
  }
  // Fills missing bars with flat ones, up to the one holding this time.
  static stretch(list, size, time) {
    for (let i = 1; i < list.length || list.at(-1).time + size <= time; i++) {
      const before = list[i - 1], next = before.time + size;
      if (list[i]?.time !== next) list.splice(i, 0, { time: next, open: before.close, high: before.close, low: before.close, close: before.close, volume: 0 });
    }
  }
}

const Live = {
  SOCKET: "wss://api.hyperliquid.xyz/ws",
  INFO: "https://api.hyperliquid.xyz/info",
  STALE: 10000, // after this long without news, the price can't be trusted
  GAP: 90, // seconds missed before we ask for what happened meanwhile
  markets: Object.fromEntries(Object.keys(MARKETS).map((id) => [id, new LiveMarket(id)])),
  offset: 0, // how far this device's clock is out
  running: false,
  waiting: [],
  lags: [],

  now() { return Date.now() + this.offset; },
  start() {
    if (this.running) return;
    this.running = true;
    this.tries = 0;
    this.open();
    this.timer = setInterval(() => this.beat(), 250);
  },
  stop() {
    this.running = false;
    clearInterval(this.timer);
    clearTimeout(this.again);
    const { socket } = this;
    this.socket = null;
    try { socket?.close(); } catch { /* it was still connecting */ }
  },
  // Waits until a market can be traded. False if that takes too long.
  ready(id, patience = 15000) {
    this.start();
    if (this.markets[id].ok(this.now())) return Promise.resolve(true);
    return new Promise((resolve) => { this.waiting.push({ id, resolve, until: Date.now() + patience }); });
  },

  open() {
    const socket = this.socket = new WebSocket(this.SOCKET);
    this.opened = Date.now();
    const lost = () => {
      if (this.socket !== socket || !this.running) return;
      this.socket = null;
      this.again = setTimeout(() => this.open(), Math.min(10000, 500 * 2 ** this.tries++));
    };
    socket.addEventListener("open", () => {
      for (const { coin } of Object.values(MARKETS)) for (const type of ["bbo", "trades", "activeAssetCtx"]) socket.send(JSON.stringify({ method: "subscribe", subscription: { type, coin } }));
    });
    socket.addEventListener("message", (event) => { if (this.socket === socket) this.hear(event.data); });
    socket.addEventListener("close", lost);
    socket.addEventListener("error", lost);
  },
  hear(text) {
    let message;
    try { message = JSON.parse(text); } catch { return; }
    const { channel, data } = message, trades = channel === "trades" && Array.isArray(data);
    const market = Object.values(this.markets).find((m) => MARKETS[m.id].coin === (trades ? data[0]?.coin : data?.coin));
    if (!market) return;
    if (trades) {
      // The first message lists old trades, which the bars already have.
      const volume = data.reduce((sum, t) => sum + (t.time > this.opened ? Number(t.sz) || 0 : 0), 0);
      if (volume && market.ready && !market.mending) market.take(market.price, this.now(), volume);
      return;
    }
    if (channel === "bbo") {
      const [bid, ask] = (data.bbo ?? []).map((side) => Number(side?.px));
      if (!(bid > 0 && ask >= bid)) return;
      this.tries = 0;
      this.checkClock(data.time);
      this.price(market, (bid + ask) / 2);
    } else if (channel === "activeAssetCtx" && market.quoted) this.price(market, market.quoted); // nothing has changed
  },
  price(market, price) {
    const now = this.now();
    market.quoted = price;
    market.heard = now;
    if (market.mending) return;
    if (!market.ready || now / 1000 - market.last > this.GAP) this.mend(market);
    else if (price !== market.price || Math.floor(now / 1000) > market.last) market.take(price, now);
  },
  // This device's clock may be wrong. The quickest of the last few messages
  // shows by how much, since one can't arrive before it was sent.
  checkClock(sent) {
    if (!Number.isFinite(sent)) return;
    this.lags.push(Date.now() - sent);
    if (this.lags.length < 20) return;
    const lag = Math.min(...this.lags.splice(0));
    this.offset = lag < -1000 || lag > 5000 ? 250 - lag : 0;
  },
  // Gets the bars we don't have.
  async mend(market) {
    market.mending = true;
    try {
      const [minutes, hours] = await Promise.all([this.history(market.id, "1m", 60, 3000), this.history(market.id, "1h", 3600, 4000)]);
      if (this.running) market.load(minutes, hours, market.quoted, this.now());
    } catch {
      setTimeout(() => { market.mending = false; }, 3000); // the next price tries again
    }
  },
  async history(id, interval, size, count) {
    const now = this.now();
    const response = await fetch(this.INFO, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(12000),
      body: JSON.stringify({ type: "candleSnapshot", req: { coin: MARKETS[id].coin, interval, startTime: now - count * size * 1000, endTime: now } }),
    });
    const list = (await response.json()).map((c) => ({ time: Math.floor(c.t / 1000 / size) * size, open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c), volume: Number(c.v) || 0 }));
    if (!list.length || !list.every((b) => b.low > 0 && b.high >= b.low && Number.isFinite(b.open + b.close + b.high))) throw new Error("That isn't price history.");
    return list;
  },
  beat() {
    const now = this.now();
    for (const market of Object.values(this.markets)) if (market.ok(now)) market.quiet(Math.floor(now / 1000) - 1);
    // A connection can die without saying so.
    if (this.socket?.readyState === 1 && Date.now() - this.opened > this.STALE * 1.5 && Object.values(this.markets).every((m) => now - m.heard > this.STALE)) this.socket.close();
    if (Date.now() - (this.pinged ?? 0) > 25000 && this.socket?.readyState === 1) { this.pinged = Date.now(); this.socket.send('{"method":"ping"}'); }
    this.waiting = this.waiting.filter(({ id, resolve, until }) => {
      const ok = this.markets[id].ok(now);
      if (ok || Date.now() > until) { resolve(ok); return false; }
      return true;
    });
  },
};
