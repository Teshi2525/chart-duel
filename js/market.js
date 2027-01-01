// The game itself, with no buttons or drawing: a made-up NQ-style market,
// each trader's score, and the practice bot.
const POINT_VALUE = 20;      // dollars per point for one NQ contract
const TICK_MS = 200;         // the price moves five times a second
const TICKS_PER_CANDLE = 10; // so a new candle starts every two seconds
const HISTORY_CANDLES = 120;

// The same seed always gives the same chart. In the real game, a server
// would choose the chart and send both players each price as it happens.
function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Market {
  constructor(seed) {
    this.random = seededRandom(seed);
    this.price = 15000 + Math.round(this.random() * 8000);
    this.volatility = 1.5;
    this.trend = 0;
    this.ticks = 0;
    this.candles = [];
    for (let i = 0; i < HISTORY_CANDLES * TICKS_PER_CANDLE; i++) this.tick();
  }

  // Moves the price once and returns the candle that changed.
  tick() {
    const r = this.random;
    if (r() < 0.01) this.trend = (r() - 0.5) * 0.5;
    // Calm and busy spells: volatility wanders but drifts back to normal.
    this.volatility += (1.5 - this.volatility) * 0.02 + (r() - 0.5) * 0.25;
    this.volatility = Math.min(4, Math.max(0.5, this.volatility));
    const noise = r() + r() + r() + r() - 2;
    const open = this.price;
    this.price = Math.round((open + this.trend + noise * this.volatility * 1.7) * 4) / 4;

    if (this.ticks % TICKS_PER_CANDLE === 0) {
      // Not a real date: the chart library just needs increasing numbers.
      this.candles.push({ time: this.candles.length * 60, open, high: open, low: open, close: open });
    }
    this.ticks++;
    const candle = this.candles[this.candles.length - 1];
    candle.close = this.price;
    candle.high = Math.max(candle.high, this.price);
    candle.low = Math.min(candle.low, this.price);
    return candle;
  }
}

class Trader {
  constructor() {
    this.side = 0; // 1 is long, -1 is short, 0 is no trade
    this.entry = 0;
    this.banked = 0;
  }
  open(price) { return this.side * (price - this.entry) * POINT_VALUE; }
  total(price) { return this.banked + this.open(price); }
  go(side, price) {
    if (side === this.side) return;
    this.banked += this.open(price);
    this.side = side;
    this.entry = price;
  }
}

class Bot extends Trader {
  // Roughly every six seconds: usually follow the recent move, sometimes not.
  think(market) {
    if (Math.random() > 1 / 30) return;
    const past = market.candles[market.candles.length - 6].close;
    const direction = Math.sign(market.price - past);
    const roll = Math.random();
    this.go(roll < 0.5 ? direction : roll < 0.75 ? -direction : 0, market.price);
  }
}
