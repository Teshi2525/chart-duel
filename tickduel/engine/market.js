import { randomInt } from './node-shims.js';
import { SYMBOLS } from './instruments.js';

export const STEP_MS = 250;
export const CANDLE_MS = 5000;
export const KEEP = 720; // one hour

/** The latest price and the last hour of candles per market, in ticks. */
export class Prices {
  constructor() { this.state = Object.fromEntries(SYMBOLS.map((s) => [s, { raw: null, added: 0, candles: [] }])); }

  /** Can orders be filled right now? */
  ok() { return true; }
  start() {}
  stop() {}
  /** Calls back once there are prices to show. */
  whenReady(fn) { fn(); }

  add(s, now, price, volume) {
    const st = this.state[s];
    st.raw = price;
    st.added = volume;
    const bucket = Math.floor(now / CANDLE_MS) * CANDLE_MS;
    const last = st.candles.at(-1);
    if (last?.[0] === bucket) {
      last[2] = Math.max(last[2], price);
      last[3] = Math.min(last[3], price);
      last[4] = price;
      last[5] += volume;
    } else {
      const open = last?.[4] ?? price;
      st.candles.push([bucket, open, Math.max(open, price), Math.min(open, price), price, volume]);
      if (st.candles.length > KEEP) st.candles.shift();
    }
  }

  get prices() { return Object.fromEntries(SYMBOLS.map((s) => [s, this.state[s].raw])); }
  /** Traded since the last step. */
  get volumes() { return Object.fromEntries(SYMBOLS.map((s) => [s, this.state[s].added])); }
  snapshot() { return Object.fromEntries(SYMBOLS.map((s) => [s, this.state[s].candles])); }
}

const MAX = 2 ** 40;
const uniform = () => (randomInt(MAX) + 0.5) / MAX;
const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());

/** Made-up prices, for the automatic tests only: they have to run without internet. Players always get server/live.js. */
export class TestMarket extends Prices {
  constructor(now = Date.now()) {
    super();
    for (const s of SYMBOLS) this.state[s].raw = 50_000;
    for (let t = now - KEEP * CANDLE_MS; t < now; t += STEP_MS) this.step(t);
  }
  step(now) { for (const s of SYMBOLS) this.add(s, now, Math.max(1000, Math.round(this.state[s].raw + normal() * 3)), 1); }
}
