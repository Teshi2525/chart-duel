import { INSTRUMENTS, RULES } from './instruments.js';

/** One player's simulated trading account inside one match. */
export class Account {
  constructor() {
    this.positions = {};
    this.trades = 0;
    this.closedOut = false;
  }

  /** side: 1 buy, -1 sell. last: last price in ticks. */
  order(symbol, side, qty, last) {
    if (!Object.hasOwn(INSTRUMENTS, symbol)) throw new Error('Unknown symbol');
    if (side !== 1 && side !== -1) throw new Error('Choose buy or sell');
    if (!Number.isInteger(qty) || qty < 1 || qty > RULES.maxContracts * 2) throw new Error('Invalid size');
    if (!Number.isInteger(last)) throw new Error('No price yet. Try again in a moment.');
    if (this.closedOut) throw new Error('Your account is closed out for this match');
    const pos = (this.positions[symbol] ??= { qty: 0, cash: 0, avg: 0 });
    const next = pos.qty + side * qty;
    if (Math.abs(next) > RULES.maxContracts) throw new Error(`Limit is ${RULES.maxContracts} contracts per symbol`);

    const fill = side === 1 ? last + 1 : last;
    if (next === 0) pos.avg = 0;
    else if (pos.qty === 0 || Math.sign(next) !== Math.sign(pos.qty)) pos.avg = fill;
    else if (Math.abs(next) > Math.abs(pos.qty)) pos.avg = (pos.avg * Math.abs(pos.qty) + fill * qty) / Math.abs(next);
    pos.qty = next;
    pos.cash -= side * qty * fill;
    this.trades++;
    return { symbol, side, qty, fill };
  }

  flatten(symbol, last) {
    const qty = this.positions[symbol]?.qty ?? 0;
    return qty ? this.order(symbol, -Math.sign(qty), Math.abs(qty), last) : null;
  }

  /** Returns the closing trades. */
  flattenAll(prices) {
    return Object.keys(this.positions).map((symbol) => this.flatten(symbol, prices[symbol])).filter(Boolean);
  }

  /** Total P&L in cents, valuing open positions at the price they would close at. */
  pnl(prices) {
    let cents = 0;
    for (const [symbol, p] of Object.entries(this.positions)) {
      const exit = p.qty < 0 ? prices[symbol] + 1 : prices[symbol];
      cents += (p.cash + p.qty * exit) * INSTRUMENTS[symbol].tickCents;
    }
    return cents;
  }

  view(prices) {
    const open = {};
    for (const [symbol, p] of Object.entries(this.positions)) {
      if (!p.qty) continue;
      const exit = p.qty < 0 ? prices[symbol] + 1 : prices[symbol];
      open[symbol] = { qty: p.qty, avg: p.avg, pnl: Math.round((exit - p.avg) * p.qty * INSTRUMENTS[symbol].tickCents) };
    }
    return { open, trades: this.trades, closedOut: this.closedOut };
  }
}
