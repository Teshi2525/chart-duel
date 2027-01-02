// Takes the rules from js/market.js, the prices from js/live.js, and the DuelPass
// from js/pass.js. Those are plain browser scripts, so they can't be imported.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const NAMES = "FEES, HIGH_FROM, GROUPS, MARKETS, END_WAIT, MAX_POSITION, Trader, Bot, Live, LiveMarket, evaluationFor, agreedFee, timingFor, newYork, POINTS, TIERS, SLOTS, OPEN";
const read = (name) => readFileSync(fileURLToPath(new URL(`../js/${name}.js`, import.meta.url)), "utf8");
// pass.js looks in the browser's storage as it loads, so it gets an empty one.
export const code = () => `${read("market")}
${read("live")}
const { POINTS, TIERS, SLOTS, OPEN } = ((localStorage, Online) => {
${read("pass")}
return { POINTS: Pass.POINTS, TIERS: Pass.TIERS, SLOTS: Profile.SLOTS, OPEN };
})({ getItem: () => null, setItem() {} }, { on: false });
`;
// Cloudflare doesn't allow new Function, so cloudflare/build.mjs saves this as a file.
export const asModule = () => `// Made by build.mjs from js/market.js, js/live.js and js/pass.js. Don't edit it.
${code()}
export { ${NAMES} };
`;

export const { FEES, HIGH_FROM, GROUPS, MARKETS, END_WAIT, MAX_POSITION, Trader, Bot, Live, LiveMarket, evaluationFor, agreedFee, timingFor, newYork, POINTS, TIERS, SLOTS, OPEN } = new Function(`${code()}\nreturn { ${NAMES} };`)();
