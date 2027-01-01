import { randomInt } from './node-shims.js';
import { INSTRUMENTS, SYMBOLS } from './instruments.js';

const MAX = 2 ** 40;
const uniform = () => (randomInt(MAX) + 0.5) / MAX;
const normal = () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());

export const STEP_MS = 250;
const CANDLE_MS = 5000;
const KEEP = 720; // one hour

/** Simulated prices. Calm and fast spells come and go; the next move is random. */
export class Market {
  constructor(now = Date.now()) {
    this.state = {};
    for (const s of SYMBOLS) this.state[s] = { raw: INSTRUMENTS[s].start, heat: 0, added: 0, candles: [] };
    for (let t = now - KEEP * CANDLE_MS; t < now; t += STEP_MS) this.step(t);
  }

  step(now) {
    for (const s of SYMBOLS) {
      const { vol, start, depth } = INSTRUMENTS[s];
      const st = this.state[s];
      st.heat = st.heat * 0.995 + normal() * 0.06;
      if (uniform() < 0.0015) st.heat += 1;
      const size = vol * Math.exp(Math.min(st.heat, 1.6));
      const before = st.raw;
      st.raw = Math.max(start * 0.5, st.raw + normal() * size + (start - st.raw) * 0.00002);
      const price = Math.round(st.raw);
      // Simulated contracts traded: busier in fast spells and on bigger moves, and no hint about the next move.
      st.added = Math.round(depth * (size / vol) * (0.3 + uniform() + Math.abs(st.raw - before) / size));
      const bucket = Math.floor(now / CANDLE_MS) * CANDLE_MS;
      const last = st.candles.at(-1);
      if (last?.[0] === bucket) {
        last[2] = Math.max(last[2], price);
        last[3] = Math.min(last[3], price);
        last[4] = price;
        last[5] += st.added;
      } else {
        const open = last?.[4] ?? price;
        st.candles.push([bucket, open, Math.max(open, price), Math.min(open, price), price, st.added]);
        if (st.candles.length > KEEP) st.candles.shift();
      }
    }
  }

  get prices() {
    return Object.fromEntries(SYMBOLS.map((s) => [s, Math.round(this.state[s].raw)]));
  }

  /** Contracts traded in the last step. */
  get volumes() {
    return Object.fromEntries(SYMBOLS.map((s) => [s, this.state[s].added]));
  }

  snapshot() {
    return Object.fromEntries(SYMBOLS.map((s) => [s, this.state[s].candles]));
  }
}
