// The game itself, with no buttons or drawing: a made-up NQ-style market,
// each trader's score, and the practice bot.
const POINT_VALUE = 20;  // dollars per point for one NQ contract, on the free chart
const TICK_MS = 400;     // each tick is one second of market time, so a live market runs 2.5x faster
const MAX_POSITION = 10; // most contracts a trader can hold

// An evaluation is bought for a fee, and the fee sets its size. size: how many
// traders take it together, counting you. Passing takes
// all the rules below, and finishing ahead of the other trader if they met them
// too. The payout is a share of the profit target, and is known before it starts.
const FEES = [5, 10, 20, 25, 50, 100];
const HIGH_FROM = 101; // the smallest larger evaluation, which has its own rules
const SHARE = 0.95; // the trader's part of the payout. The firm keeps the rest
const GROUPS = [2, 4, 6, 10]; // how many traders can take one together
const cents = (amount) => Math.round(amount * 100) / 100;
function evaluationFor(fee, size = 2) {
  const larger = fee >= HIGH_FROM;
  const account = fee * 100, target = cents(account * 0.05), payout = cents(target * 0.2 * size);
  return {
    account, target, payout,
    loss: larger ? null : cents(account * 0.04), // losing more stops their trading until the timer ends. null: no limit
    trades: larger ? 1 : 3, // the fewest they can make
    point: account / 1000, // dollars per point for one contract, so every size is equally hard
    reward: cents(payout * SHARE), // what reaches the wallet
  };
}
// The largest fee that suits two traders, or null if none does.
function agreedFee(a, b) {
  const fee = Math.min(a.most, b.most);
  return fee >= Math.max(a.least, b.least) ? fee : null;
}
const MATCH_SECONDS = 120; // every match
// Live: the market runs by itself. Candle by candle: it waits until you ask for
// the next one. The clock runs either way, and you can switch during a match.
const PACES = { live: "Live", candle: "Candle by candle" };

const TIMEFRAMES = [
  ["1s", 1], ["5s", 5], ["15s", 15], ["30s", 30],
  ["1m", 60], ["2m", 120], ["3m", 180], ["5m", 300], ["15m", 900], ["30m", 1800],
  ["1h", 3600], ["2h", 7200], ["4h", 14400], ["D", 86400], ["W", 604800],
];
const MAX_BARS = 1500;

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

// Adds a small bar to a list of bigger ones, starting a new one when needed.
function mergeBar(list, size, bar) {
  const time = Math.floor(bar.time / size) * size;
  const last = list[list.length - 1];
  if (!last || last.time !== time) {
    list.push({ ...bar, time });
    return;
  }
  last.high = Math.max(last.high, bar.high);
  last.low = Math.min(last.low, bar.low);
  last.close = bar.close;
  last.volume += bar.volume;
}

class Market {
  // seed: a number, or a function giving random numbers, which the server uses.
  constructor(seed) {
    this.random = typeof seed === "function" ? seed : seededRandom(seed);
    this.anchor = this.price = 15000 + Math.round(this.random() * 8000);
    this.activity = 1;
    this.trend = 0;
    this.time = 0; // market seconds, not a real date
    // Old history only needs hourly bars, recent history needs seconds.
    this.hours = [];
    this.minutes = [];
    this.seconds = [];
    for (let i = 0; i < 168 * 120; i++) this.hours.push(this.nextBar(3600));
    for (let i = 0; i < 60 * 24 * 10; i++) {
      const bar = this.nextBar(60);
      this.minutes.push(bar);
      mergeBar(this.hours, 3600, bar);
    }
    for (let i = 0; i < 3600 * 4; i++) this.tick();
  }

  nextBar(length) {
    const r = this.random;
    if (r() < 0.03) this.trend = (r() - 0.5) * 0.5;
    // Calm and busy spells: activity wanders but drifts back to normal.
    this.activity += (1 - this.activity) * 0.03 + (r() - 0.5) * 0.2;
    this.activity = Math.min(3, Math.max(0.4, this.activity));
    const spread = 1.5 * Math.sqrt(length) * this.activity;
    const pull = length === 3600 ? (this.anchor - this.price) * 0.0008 : 0;
    const steps = length === 1 ? 4 : 12;
    const open = this.price;
    let price = open, high = open, low = open;
    for (let i = 0; i < steps; i++) {
      const noise = (r() + r() + r() + r() - 2) * 1.73;
      price += (this.trend * spread + pull) / steps + (noise * spread) / Math.sqrt(steps);
      price = Math.max(1000, Math.round(price * 4) / 4);
      high = Math.max(high, price);
      low = Math.min(low, price);
    }
    this.price = price;
    const volume = Math.round(length * this.activity * (2 + r() * 6) * (1 + Math.abs(price - open) / spread));
    const bar = { time: this.time, open, high, low, close: price, volume };
    this.time += length;
    return bar;
  }

  // Moves the market one second and returns that second's bar.
  tick() {
    const bar = this.nextBar(1);
    this.seconds.push(bar);
    mergeBar(this.minutes, 60, bar);
    mergeBar(this.hours, 3600, bar);
    return bar;
  }

  bars(size) {
    const source = size < 60 ? this.seconds : size < 3600 ? this.minutes : this.hours;
    const result = [];
    for (const bar of source) mergeBar(result, size, bar);
    return result.slice(-MAX_BARS);
  }
}

class Trader {
  // terms: from evaluationFor(). Without them there are no rules to meet.
  constructor(terms = null) {
    this.terms = terms;
    this.point = terms?.point ?? POINT_VALUE;
    this.position = 0; // contracts: above zero is long, below zero is short
    this.average = 0;
    this.banked = 0;
    this.trades = 0; // how many have been closed
    this.broke = false; // whether they lost more than the limit
  }
  open(price) { return this.position * (price - this.average) * this.point; }
  total(price) { return cents(this.banked + this.open(price)); }

  // Buys (above zero) or sells (below zero). Returns false if at the limit.
  trade(amount, price) {
    const target = Math.max(-MAX_POSITION, Math.min(MAX_POSITION, this.position + amount));
    let change = target - this.position;
    if (!change) return false;
    if (this.position && Math.sign(change) !== Math.sign(this.position)) {
      const closing = Math.min(Math.abs(change), Math.abs(this.position));
      this.banked += Math.sign(this.position) * closing * (price - this.average) * this.point;
      this.position += Math.sign(change) * closing;
      change -= Math.sign(change) * closing;
      if (!this.position) this.trades++;
    }
    if (change) {
      const held = Math.abs(this.position), added = Math.abs(change);
      this.average = (this.average * held + price * added) / (held + added);
      this.position += change;
    }
    return true;
  }
  flatten(price) { return this.trade(-this.position, price); }

  // Stops the trader for good if they have lost more than the limit. Call on
  // every tick. Returns true the moment it happens.
  checkLimit(price) {
    if (this.broke || this.terms.loss === null || this.total(price) >= -this.terms.loss) return false;
    this.flatten(price);
    this.broke = true;
    return true;
  }
  // How each rule stands. An open trade counts, because it closes at the end.
  rules(price) {
    return { target: this.total(price) >= this.terms.target, loss: !this.broke, trades: this.trades + (this.position ? 1 : 0) >= this.terms.trades };
  }
  met(price) { return Object.values(this.rules(price)).every(Boolean); }
}

// The chart's prices, worked out once and shared by all the bots.
class Feed {
  constructor(seed) {
    this.market = new Market(seed);
    this.prices = this.market.seconds.slice(-60).map((bar) => bar.close);
    this.before = this.prices.length - 1;
  }
  // The price after this many ticks. Below zero is before the start.
  at(ticks) {
    while (this.prices.length <= this.before + ticks) this.prices.push(this.market.tick().close);
    return this.prices[this.before + ticks];
  }
}

// Goes through the same chart as you at its own pace. The same seed and number
// always make the same trades, so every friend in a group sees the same bot.
class Bot extends Trader {
  constructor(feed, seed, number, terms) {
    super(terms);
    this.feed = feed;
    this.random = seededRandom((seed ^ Math.imul(number + 1, 0x9e3779b1)) >>> 0);
    this.speed = 1 + this.random() * 2;
    this.ticks = 0;
  }
  get price() { return this.feed.at(this.ticks); }
  get score() { return this.total(this.price); }
  get passed() { return this.met(this.price); }
  // Catches up with the match clock, given the time since the start.
  run(elapsed) {
    for (const due = Math.floor((elapsed / TICK_MS) * this.speed); this.ticks < due;) {
      this.ticks++;
      if (!this.broke && !this.checkLimit(this.price)) this.think();
    }
  }
  // Roughly every six seconds: usually follow the recent move, sometimes not.
  think() {
    const { random, price } = this;
    if (random() > 1 / 30) return;
    const past = this.feed.at(this.ticks - 39);
    const direction = Math.sign(price - past);
    const roll = random();
    const size = 1 + Math.floor(random() * 3);
    const target = roll < 0.5 ? direction * size : roll < 0.75 ? -direction * size : 0;
    this.trade(target - this.position, price);
  }
}
