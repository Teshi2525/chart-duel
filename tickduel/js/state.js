export const S = {
  user: null, rules: null, inst: null, candles: {}, prices: {}, dir: {}, lobby: null,
  waiting: null, match: null, skew: 0,
  slip: { size: 2, stake: 100, minutes: 5, start: 'now' },
};
try { Object.assign(S.slip, JSON.parse(localStorage.getItem('slip') ?? '{}')); } catch { /* use defaults */ }
export const saveSlip = () => localStorage.setItem('slip', JSON.stringify(S.slip));
export const serverNow = () => Date.now() + S.skew;
export const fmtPrice = (sym, ticks) => (ticks * S.inst[sym].tick).toLocaleString('en-US', { minimumFractionDigits: S.inst[sym].decimals, maximumFractionDigits: S.inst[sym].decimals });

/** Applies a price tick to the local candles, the same way the server does. */
export function applyPrices({ at, p, v }) {
  for (const [sym, price] of Object.entries(p)) {
    if (S.prices[sym] !== undefined && price !== S.prices[sym]) S.dir[sym] = Math.sign(price - S.prices[sym]);
    S.prices[sym] = price;
    const list = S.candles[sym];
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
