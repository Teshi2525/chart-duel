// The same rules and the same live prices the website uses, read from
// js/market.js and js/live.js, so the two can't drift apart. Those are plain
// browser scripts, so they can't be imported.
import { readFileSync } from "node:fs";

const source = ["market", "live"].map((name) => readFileSync(new URL(`../js/${name}.js`, import.meta.url), "utf8")).join("\n");
const names = "FEES, HIGH_FROM, GROUPS, MARKETS, END_WAIT, MAX_POSITION, Trader, Bot, Live, LiveMarket, evaluationFor, agreedFee, timingFor, newYork";
export const { FEES, HIGH_FROM, GROUPS, MARKETS, END_WAIT, MAX_POSITION, Trader, Bot, Live, LiveMarket, evaluationFor, agreedFee, timingFor, newYork } =
  new Function(`${source}\nreturn { ${names} };`)();

// What earns DualPoints and what they unlock, from js/pass.js. That file looks in
// the browser's storage as it loads, so it gets an empty one.
export const { POINTS, TIERS, SLOTS } = new Function("localStorage", "Online", `${readFileSync(new URL("../js/pass.js", import.meta.url), "utf8")}
return { POINTS: Pass.POINTS, TIERS: Pass.TIERS, SLOTS: Profile.SLOTS };`)({ getItem: () => null, setItem() {} }, { on: false });

// The practice bots. Keep this the same as RIVALS in js/site.js.
export const RIVALS = [
  { name: "Old Crane", rating: 1480 }, { name: "Salt Monk", rating: 1390 }, { name: "Night Heron", rating: 1310 },
  { name: "Iron Carp", rating: 1235 }, { name: "Paper Tiger", rating: 1160 }, { name: "Kage", rating: 1090 },
  { name: "Ninth Ronin", rating: 1030 }, { name: "Mizu", rating: 960 }, { name: "Loud Cicada", rating: 890 },
  { name: "Wet Lantern", rating: 810 },
];

// Something the person asking should be told. Any other error is ours.
export class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
