// The rules, with no buttons or drawing: fees, times, each trader's score and
// the practice bot. Also the made-up market used by the practice chart and the
// previews. Evaluations use real prices instead, from live.js.
const POINT_VALUE = 20;  // dollars per point for one NQ contract, on the free chart
const TICK_MS = 400;     // on the made-up market, each tick is one second, so it runs 2.5x faster
const MAX_POSITION = 10; // most contracts a trader can hold

// An evaluation is bought for a fee, and the fee sets its size. size: how many
// traders take it together, counting you. Passing takes
// all the rules below, and finishing ahead of the other trader if they met them
// too. The reward is a share of the profit target, known before it starts. The firm
// pays it, and it doesn't come out of anyone's fee.
const FEES = [5, 10, 20, 25, 50, 100];
const HIGH_FROM = 101; // the smallest larger evaluation, which has its own rules
const REWARD = 0.19, TIED = 0.2; // of the profit target, for each trader in the evaluation
const GROUPS = [2, 4, 6, 10]; // how many traders can take one together
const cents = (amount) => Math.round(amount * 100) / 100;
// The markets to trade. "coin" is the name Hyperliquid uses. "swing" is how far
// the price usually moves during an evaluation, in points, on weekdays and on
// weekends. It was measured in December 2026 and sets what a point is worth.
const MARKETS = {
  nas: { label: "NAS100", coin: "xyz:XYZ100", swing: { short: [10, 9], medium: [40, 50], day: [200, 140] } },
  btc: { label: "Bitcoin", coin: "BTC", swing: { short: [55, 70], medium: [190, 350], day: [850, 900] } },
};
const lengthOf = (fee) => (fee >= HIGH_FROM ? "day" : fee >= 50 ? "medium" : "short");
// market and weekend only change what a point is worth.
function evaluationFor(fee, size = 2, { market = "nas", weekend = false } = {}) {
  const larger = fee >= HIGH_FROM;
  const account = fee * 100, target = cents(account * 0.05);
  return {
    account, target,
    loss: larger ? null : cents(account * 0.04), // losing more stops their trading until the timer ends. null: no limit
    trades: larger ? 1 : 3, // the fewest they can make
    // Dollars per point for one contract. The usual move with 2 contracts is
    // worth the profit target, so every size, market and length is equally hard.
    point: Math.max(0.01, cents(target / 2 / MARKETS[market].swing[lengthOf(fee)][Number(weekend)])),
    reward: cents(target * REWARD * size), // for the one who passes
    shared: cents(target * TIED * size), // split equally instead, if several tie for it
  };
}

// ---------- How long an evaluation lasts ----------
// Everything goes by the clock in New York.

const SECONDS = { short: [120, 300], medium: [1200, 3600] }; // on weekdays and on weekends
const OPENS = 9 * 60 + 30, CLOSES = [15 * 60 + 50, 16 * 60]; // larger evaluations, in minutes after midnight
const LAST_START = 60 * 60000; // none start in the last hour
const END_WAIT = 60 * 60000; // how long the others have once someone asks to end a larger one

const newYorkClock = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" });
function newYork(time) {
  const part = Object.fromEntries(newYorkClock.formatToParts(time).map(({ type, value }) => [type, value]));
  const [year, month, day, hour, minute, second] = ["year", "month", "day", "hour", "minute", "second"].map((key) => Number(part[key]));
  return { year, month, day, hour, minute, weekend: ["Sat", "Sun"].includes(part.weekday), asUTC: Date.UTC(year, month - 1, day, hour, minute, second) };
}
// The moment New York's clock shows this many minutes after midnight, on the
// same day as time or some days later.
function newYorkTime(time, minutes, days = 0) {
  const { year, month, day } = newYork(time), wanted = Date.UTC(year, month - 1, day + days, 0, minutes);
  const near = wanted + 5 * 3600000;
  return wanted + (near - newYork(near).asUTC);
}
// When an evaluation bought now would end. A larger one runs until the end of
// the session. Outside it, open is false and opens says when the next one is.
function timingFor(fee, now) {
  const length = lengthOf(fee), { weekend } = newYork(now);
  if (length !== "day") { const seconds = SECONDS[length][Number(weekend)]; return { length, weekend, open: true, seconds, ends: now + seconds * 1000 }; }
  const opens = newYorkTime(now, OPENS), ends = newYorkTime(now, CLOSES[Number(weekend)]);
  return { length, weekend, open: now >= opens && now <= ends - LAST_START, seconds: Math.max(1, Math.round((ends - now) / 1000)), ends, opens: now < opens ? opens : newYorkTime(now, OPENS, 1) };
}

// The largest fee that suits two traders, or null if none does.
function agreedFee(a, b) {
  const fee = Math.min(a.most, b.most);
  return fee >= Math.max(a.least, b.least) ? fee : null;
}
// For the practice chart. Live: the market runs by itself. Candle by candle: it
// waits until you ask for the next one.
const PACES = { live: "Live", candle: "Candle by candle" };

const TIMEFRAMES = [
  ["1s", 1], ["5s", 5], ["15s", 15], ["30s", 30],
  ["1m", 60], ["2m", 120], ["3m", 180], ["5m", 300], ["15m", 900], ["30m", 1800],
  ["1h", 3600], ["2h", 7200], ["4h", 14400], ["D", 86400], ["W", 604800],
];
const MAX_BARS = 1500;

// The same seed always gives the same numbers.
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

// Trades the live market. Its choices come from the seed, its number and the
// time, so every friend in a group sees the same bot, even after losing the
// connection for a while.
class Bot extends Trader {
  // starts and seconds: when the evaluation began and how long it lasts.
  constructor(market, seed, number, terms, { starts, seconds }) {
    super(terms);
    this.market = market;
    this.seed = seed ^ Math.imul(number + 1, 0x9e3779b1);
    this.at = Math.ceil(starts / 1000); // the last second it has traded
    this.price = market.closeAt(this.at);
    this.chance = 24 / seconds; // about 24 decisions, however long it lasts
    this.look = Math.max(10, Math.round(seconds * 0.13)); // how far back it looks, in seconds
    this.locked = false; // whether it has asked to end, so it can't trade
  }
  get score() { return this.total(this.price); }
  get passed() { return this.met(this.price); }
  // Catches up to this moment, second by second.
  run(now) {
    for (const until = Math.floor(now / 1000); this.at < until;) {
      this.at++;
      this.price = this.market.closeAt(this.at);
      if (!this.broke && !this.locked && !this.checkLimit(this.price)) this.think();
    }
  }
  // Usually follows the recent move, sometimes not.
  think() {
    const random = seededRandom(this.seed ^ Math.imul(this.at, 0x85ebca6b));
    if (random() > this.chance) return;
    const direction = Math.sign(this.price - this.market.closeAt(this.at - this.look));
    const roll = random();
    const size = 1 + Math.floor(random() * 3);
    const target = roll < 0.5 ? direction * size : roll < 0.75 ? -direction * size : 0;
    this.trade(target - this.position, this.price);
  }
}
