// The same rules the website uses, read from js/market.js, so the two can't drift
// apart. That file is a plain browser script, so it can't be imported.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../js/market.js", import.meta.url), "utf8");
export const { FEES, HIGH_FROM, GROUPS, MATCH_SECONDS, TICK_MS, MAX_POSITION, TIMEFRAMES, Market, Trader, Bot, evaluationFor, agreedFee } =
  new Function(`${source}\nreturn { FEES, HIGH_FROM, GROUPS, MATCH_SECONDS, TICK_MS, MAX_POSITION, TIMEFRAMES, Market, Trader, Bot, evaluationFor, agreedFee };`)();

// The practice bots. Keep this the same as RIVALS in js/site.js.
export const RIVALS = [
  { name: "Old Crane", rating: 1480 }, { name: "Salt Monk", rating: 1390 }, { name: "Night Heron", rating: 1310 },
  { name: "Iron Carp", rating: 1235 }, { name: "Paper Tiger", rating: 1160 }, { name: "Kage", rating: 1090 },
  { name: "Ninth Ronin", rating: 1030 }, { name: "Mizu", rating: 960 }, { name: "Loud Cicada", rating: 890 },
  { name: "Wet Lantern", rating: 810 },
];

// Random numbers nobody can predict. A seed could be guessed from the start of
// the chart, which would show the guesser the rest of it.
export function secureRandom() {
  let pool = new Uint32Array(0), next = 0;
  return () => {
    if (next === pool.length) {
      const bytes = randomBytes(16384);
      pool = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
      next = 0;
    }
    return pool[next++] / 4294967296;
  };
}

// Something the person asking should be told. Any other error is ours.
export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
