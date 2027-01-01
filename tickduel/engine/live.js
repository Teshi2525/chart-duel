import { INSTRUMENTS, SYMBOLS } from './instruments.js';
import { Prices } from './market.js';

const SOCKET = 'wss://api.hyperliquid.xyz/ws', INFO = 'https://api.hyperliquid.xyz/info';
const STALE_MS = 10_000; // the source sends something for every market each second
const PING_MS = 25_000, RETRY_MAX_MS = 10_000, HOUR_MS = 3_600_000;
const BY_COIN = Object.fromEntries(SYMBOLS.map((s) => [INSTRUMENTS[s].coin, s]));
const ticks = (s, price) => Math.round(Number(price) / INSTRUMENTS[s].tick);

/** Real prices from Hyperliquid's public feed: the middle between the best buyer and the best seller. No key needed. */
export class LiveMarket extends Prices {
  constructor({ WebSocket = globalThis.WebSocket, fetch = (...a) => globalThis.fetch(...a) } = {}) {
    super();
    Object.assign(this, { WebSocket, fetch, running: false, waiting: [], retry: 0 });
    this.feed = Object.fromEntries(SYMBOLS.map((s) => [s, { price: null, volume: 0, heard: 0 }]));
  }

  ok(now = Date.now()) { return SYMBOLS.every((s) => this.feed[s].price !== null && now - this.feed[s].heard < STALE_MS); }

  whenReady(fn) { if (this.seeded && this.ok()) fn(); else this.waiting.push(fn); }
  settle() {
    if (!this.waiting.length || !this.seeded || !this.ok()) return;
    this.step(Date.now());
    for (const fn of this.waiting.splice(0)) fn();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.seeded = false;
    this.open();
    this.seed();
    this.timer = setInterval(() => {
      // A connection can die without saying so.
      if (this.ws?.readyState === 1 && this.ok()) this.ws.send('{"method":"ping"}'); else if (this.ws?.readyState === 1) this.ws.close();
    }, PING_MS);
  }
  stop() {
    this.running = false;
    clearInterval(this.timer);
    clearTimeout(this.again);
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch { /* it was still connecting */ }
  }

  open() {
    let ws;
    const lost = () => {
      if (this.ws !== ws || !this.running) return;
      this.ws = null;
      this.again = setTimeout(() => this.open(), Math.min(RETRY_MAX_MS, 500 * 2 ** this.retry++));
    };
    try { ws = new this.WebSocket(SOCKET); } catch { this.ws = ws; return lost(); }
    this.ws = ws;
    ws.addEventListener('open', () => {
      for (const coin of Object.keys(BY_COIN)) for (const type of ['bbo', 'trades', 'activeAssetCtx']) ws.send(JSON.stringify({ method: 'subscribe', subscription: { type, coin } }));
    });
    ws.addEventListener('message', (e) => { if (this.ws === ws) this.read(e.data); });
    ws.addEventListener('close', lost);
    ws.addEventListener('error', lost);
  }

  read(text) {
    let m;
    try { m = JSON.parse(text); } catch { return; }
    const trades = m.channel === 'trades' && Array.isArray(m.data) ? m.data : null;
    const s = BY_COIN[trades ? trades[0]?.coin : m.data?.coin], f = this.feed[s];
    if (!f) return;
    if (m.channel === 'bbo') {
      const [bid, ask] = (m.data.bbo ?? []).map((x) => Number(x?.px));
      if (!(bid > 0 && ask >= bid)) return;
      f.price = ticks(s, (bid + ask) / 2);
    } else if (trades) { if (this.seeded) for (const t of trades) f.volume += Number(t.sz) || 0; return; } else if (m.channel !== 'activeAssetCtx') return;
    f.heard = Date.now();
    this.retry = 0;
    this.settle();
  }

  /** The last hour as 1 minute candles, so the chart isn't empty at the start. */
  async seed(now = Date.now()) {
    await Promise.all(SYMBOLS.map(async (s) => {
      try {
        const res = await this.fetch(INFO, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000),
          body: JSON.stringify({ type: 'candleSnapshot', req: { coin: INSTRUMENTS[s].coin, interval: '1m', startTime: now - HOUR_MS, endTime: now } }),
        });
        const list = await res.json();
        if (Array.isArray(list) && list.length) this.state[s].candles = list.map((c) => [c.t, ticks(s, c.o), ticks(s, c.h), ticks(s, c.l), ticks(s, c.c), Number(c.v) || 0]);
      } catch { /* the chart starts with the first live price */ }
    }));
    this.seeded = true;
    this.settle();
  }

  step(now) {
    if (!this.seeded || !this.ok(now)) return;
    for (const s of SYMBOLS) {
      const f = this.feed[s];
      this.add(s, now, f.price, Math.round(f.volume * 1e4) / 1e4);
      f.volume = 0;
    }
  }
}
