export const S = {
  user: null, rules: null, inst: null, old: {}, down: false, candles: {}, prices: {}, dir: {}, lobby: null,
  rooms: new Map(), matches: new Map(), results: new Map(), // by id: seats you wait in, matches you play, results you haven't seen
  match: null, // the one on screen
  feed: 'main', skew: 0,
  slip: { size: 2, stake: 100, minutes: 5, start: 'now' },
};
try { Object.assign(S.slip, JSON.parse(localStorage.getItem('slip') ?? '{}')); } catch { /* use defaults */ }
export const saveSlip = () => localStorage.setItem('slip', JSON.stringify(S.slip));
export const serverNow = () => Date.now() + S.skew;
/** The market a screen opens with. */
export const HOME = 'NAS100';
export const fmtPrice = (sym, ticks) => { const { tick, decimals: n } = S.inst[sym] ?? S.old[sym]; return (ticks * tick).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }); };

/** Prices by source. A match on a friend's page has its own; everything else uses 'main'. */
export const feeds = {};
export function setFeed(name, { candles, now }) {
  feeds[name] = { candles, prices: Object.fromEntries(Object.entries(candles).map(([s, c]) => [s, c.at(-1)[4]])), dir: {}, skew: now - Date.now() };
  if (S.feed === name) useFeed(name);
}
/** Chooses which prices the screen shows. */
export function useFeed(name = 'main') { S.feed = name; Object.assign(S, feeds[name] ?? feeds.main); }

/** Applies a price tick to the local candles, the same way the server does. */
export function applyPrices({ at, p, v, feed = 'main' }) {
  const f = feeds[feed];
  if (!f) return;
  for (const [sym, price] of Object.entries(p)) {
    if (f.prices[sym] !== undefined && price !== f.prices[sym]) f.dir[sym] = Math.sign(price - f.prices[sym]);
    f.prices[sym] = price;
    const list = f.candles[sym];
    const bucket = Math.floor(at / 5000) * 5000;
    const last = list.at(-1);
    if (last[0] === bucket) {
      last[2] = Math.max(last[2], price); last[3] = Math.min(last[3], price); last[4] = price; last[5] = (last[5] ?? 0) + (v?.[sym] ?? 0);
    } else {
      list.push([bucket, last[4], Math.max(last[4], price), Math.min(last[4], price), price, v?.[sym] ?? 0]);
      if (list.length > 1500) list.shift();
    }
  }
}
