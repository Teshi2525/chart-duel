// The same rules and the same live prices the website uses, so the two can't drift
// apart. "#website" is website.js here, and a file cloudflare/build.mjs writes on
// Cloudflare. package.json says which.
export { FEES, HIGH_FROM, GROUPS, MARKETS, END_WAIT, MAX_POSITION, Trader, Bot, Live, LiveMarket, evaluationFor, agreedFee, timingFor, newYork, POINTS, TIERS, SLOTS, OPEN } from "#website";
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
