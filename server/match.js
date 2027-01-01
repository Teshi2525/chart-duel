// One evaluation, from the chart to the result. Everything that decides it
// happens here: a trader's page only says what it wants to do, and is only sent
// the prices that trader has reached.
import { gzipSync } from "node:zlib";
import { Bot, MATCH_SECONDS, MAX_POSITION, Market, Problem, RIVALS, TICK_MS, TIMEFRAMES, Trader, evaluationFor, secureRandom } from "./rules.js";

const LEAD = 3000; // time to load the chart before the clock starts
const LONGEST_STEP = 300; // "Next candle" moves five minutes at most
const LONGEST_CHART = 40000; // ticks. Nobody gets near it by trading normally
const TICK = 0.25; // the smallest step in price
const toTick = (price) => Math.round(price / TICK) * TICK;
const inCents = (dollars) => Math.round(dollars * 100);

// The hidden chart, made as far as the furthest trader has got.
class Chart {
  constructor(random) {
    this.market = new Market(random);
    const { hours, minutes, seconds } = this.market;
    this.before = seconds.slice(-60).map((bar) => bar.close); // for the bots, which look back a little
    this.time = this.market.time;
    this.bars = []; // one for each tick since the start
    // Packed now, before any later price can find its way in. Each bar opens at
    // the last one's close, so it's [high - open, low - open, close - open,
    // volume], with prices in quarter points.
    const pack = (size, list) => ({ size, time: list[0].time, open: list[0].open, bars: list.map((b) => [b.high - b.open, b.low - b.open, b.close - b.open].map((n) => n / TICK).concat(b.volume)) });
    this.history = gzipSync(JSON.stringify([pack(3600, hours), pack(60, minutes), pack(1, seconds)]));
    // Only the last bar of each is needed to carry on. The rest is 8 MB a match.
    for (const list of ["hours", "minutes", "seconds"]) this.market[list] = this.market[list].slice(-1);
  }
  bar(tick) {
    while (this.bars.length < tick) { const { open, high, low, close, volume } = this.market.tick(); this.bars.push([open, high, low, close, volume]); }
    return this.bars[tick - 1];
  }
  // The price after this many ticks. Below zero is before the start.
  at(tick) { return tick > 0 ? this.bar(tick)[3] : this.before[this.before.length - 1 + tick]; }
}

class Player {
  constructor(user, chart, terms, start) {
    Object.assign(this, { user, chart, terms, pace: "live", from: start, done: 0, ticks: 0, left: false, news: [] });
    this.trader = new Trader(terms);
    this.clearLevels();
  }
  get price() { return this.chart.at(this.ticks); }
  get score() { return this.trader.total(this.price); }
  get met() { return !this.left && this.trader.met(this.price); }
  clearLevels() { this.stop = this.target = this.trail = null; }

  // Moves along the chart, checking the stop, the target and the loss limit at
  // every tick, so they are reached in the right order.
  advance(ticks) {
    for (const end = Math.min(LONGEST_CHART, this.ticks + ticks); this.ticks < end;) {
      this.ticks++;
      this.checkLevels();
      if (this.trader.checkLimit(this.price)) { this.clearLevels(); this.news.push("limit"); }
    }
  }
  // Brings a live market up to this moment.
  catchUp(now) {
    if (this.pace !== "live") return;
    const due = Math.max(0, Math.floor((now - this.from) / TICK_MS)) - this.done;
    this.done += Math.max(0, due);
    this.advance(due);
  }
  setPace(pace, now) {
    if (!["live", "candle"].includes(pace)) throw new Problem("Choose live or candle.");
    this.catchUp(now);
    if (pace !== this.pace) Object.assign(this, { pace, from: now, done: 0 });
  }
  nextCandle(timeframe) {
    if (this.pace !== "candle") throw new Problem("Switch to candle by candle first.", 409);
    const size = Math.min(LONGEST_STEP, new Map(TIMEFRAMES).get(timeframe) ?? 0);
    if (!size) throw new Problem("That isn't a timeframe.");
    this.advance(size - ((this.chart.time + this.ticks) % size));
  }

  // side: 1 buys, -1 sells, 0 closes.
  order(side, quantity) {
    if (![1, -1, 0].includes(side) || (side && (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_POSITION))) throw new Problem("That isn't an order.");
    const { trader } = this, before = Math.sign(trader.position);
    if (trader.broke) throw new Problem("You passed the loss limit, so you can't trade any more in this evaluation.", 409);
    if (side) trader.trade(side * quantity, this.price); else trader.flatten(this.price);
    if (Math.sign(trader.position) !== before) this.clearLevels(); // closed or turned round
  }

  // ---------- Stop loss and take profit ----------
  // The same rules as Brackets in js/brackets.js.

  get side() { return Math.sign(this.trader.position); }
  setLevels({ stop, target, trail }) {
    if (!this.side) throw new Problem("Open a trade first.", 409);
    for (const level of [stop, target]) if (level !== undefined && level !== null && !(Number.isFinite(level) && level > 0 && level < 1e6)) throw new Problem("That isn't a price.");
    if (trail !== undefined && typeof trail !== "boolean") throw new Problem("Trail is on or off.");
    // A stop has to sit behind the price, and a target ahead of it.
    const allowed = (level, ahead) => (ahead > 0 ? Math.max(level, toTick(this.price) + TICK) : Math.min(level, toTick(this.price) - TICK));
    if (stop !== undefined) this.stop = stop === null ? null : allowed(stop, -this.side);
    if (target !== undefined) this.target = target === null ? null : allowed(target, this.side);
    if (this.stop === null || trail === false) this.trail = null;
    else if (trail || (stop !== undefined && this.trail !== null)) this.trail = Math.abs(this.price - this.stop);
  }
  // A stop fills at the price of that moment, and a target at its own price.
  checkLevels() {
    const { side, price } = this;
    if (!side) return;
    if (this.trail !== null && this.stop !== null) {
      const follow = toTick(price - side * this.trail);
      if ((follow - this.stop) * side > 0) this.stop = follow;
    }
    const stopped = this.stop !== null && (price - this.stop) * side <= 0;
    if (!stopped && !(this.target !== null && (price - this.target) * side >= 0)) return;
    this.trader.flatten(stopped ? price : this.target);
    this.clearLevels();
    this.news.push(stopped ? "stop" : "target");
  }

  state() {
    const { position, average, banked, trades, broke } = this.trader;
    return { tick: this.ticks, pace: this.pace, position, average, banked, trades, broke, score: this.score, stop: this.stop, target: this.target, trail: this.trail };
  }
}

export class Match {
  // users: [{ id, name, rating }]. Bots fill the spots that are left.
  constructor({ id, mode, fee, size, users, bots, now, seconds = MATCH_SECONDS, lead = LEAD }) {
    Object.assign(this, { id, mode, fee, size, over: false });
    this.starts = now + lead;
    this.ends = this.starts + seconds * 1000;
    this.terms = evaluationFor(fee, size);
    const random = secureRandom();
    this.chart = new Chart(random);
    this.players = new Map(users.map((user) => [user.id, new Player(user, this.chart, this.terms, this.starts)]));
    this.bots = bots.map((bot, i) => ({ ...bot, trader: new Bot(this.chart, Math.floor(random() * 2 ** 32), i, this.terms) }));
  }
  // Practice bots for the empty spots, closest in rating first.
  static botsFor(users, size) {
    const level = users.reduce((sum, u) => sum + u.rating, 0) / users.length;
    return RIVALS.toSorted((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, size - users.length);
  }

  // Runs something a trader asked for, on the chart as it is for them now.
  act(user, now, work) {
    const player = this.players.get(user);
    if (this.over || now >= this.ends || player.left) throw new Problem("That evaluation has ended.", 409);
    if (now < this.starts) throw new Problem("It hasn't started yet.", 409);
    player.catchUp(now);
    work(player);
    return player.state();
  }
  // Brings everyone up to date. Returns true when time is up, or nobody is left.
  step(now) {
    const until = Math.min(now, this.ends);
    for (const player of this.players.values()) if (!player.left) player.catchUp(until);
    for (const { trader } of this.bots) trader.run(until - this.starts);
    return now >= this.ends || [...this.players.values()].every((p) => p.left);
  }
  scores() {
    return [...[...this.players.values()].map((p) => ({ id: p.user.id, name: p.user.name, score: p.score, left: p.left })),
      ...this.bots.map((b) => ({ id: null, name: b.name, bot: true, score: b.trader.score, left: false }))];
  }
  // What a page needs to join in, or to come back after losing its connection.
  show(user) {
    const player = this.players.get(user), { id, mode, fee, size, terms, starts, ends } = this;
    return { id, mode, fee, size, terms, starts, ends, traders: this.scores(), you: player.state(), bars: this.chart.bars.slice(0, player.ticks) };
  }

  // Everyone's result. Payments are in cents.
  results() {
    this.over = true;
    const seats = [...[...this.players.values()].map((p) => ({ id: p.user.id, name: p.user.name, rating: p.user.rating, left: p.left, broke: p.trader.broke, score: p.score, met: p.met })),
      ...this.bots.map((b) => ({ id: null, name: b.name, rating: b.rating, left: false, broke: b.trader.broke, score: b.trader.score, met: b.trader.passed }))];
    const passers = seats.filter((s) => s.met), best = Math.max(...passers.map((s) => s.score));
    const first = passers.filter((s) => s.score === best).length;
    const placed = (s) => (!s.met || s.score < best ? "Lost" : first > 1 ? "Tied" : "Won");
    return seats.map((s) => {
      const result = placed(s);
      // Traders who tie for the highest profit share the whole payout.
      const payment = { Won: inCents(this.terms.reward), Tied: Math.floor(inCents(this.terms.payout) / first), Lost: 0 }[result];
      return { id: s.id, name: s.name, score: inCents(s.score), met: s.met, left: s.left, result, payment, rating: this.mode === "friends" ? s.rating : Match.rate(s, seats.filter((o) => o !== s)) };
    });
  }
  // As in chess: finishing ahead of a higher-rated trader is worth more. Matches
  // js/site.js and js/play.js.
  static rate(me, others) {
    const average = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
    const against = (o) => (me.left || me.broke ? 0 : me.met !== o.met ? Number(me.met) : me.score > o.score ? 1 : me.score < o.score ? 0 : 0.5);
    const expected = 1 / (1 + 10 ** ((average(others.map((o) => o.rating)) - me.rating) / 400));
    return Math.max(100, Math.round(me.rating + 32 * (average(others.map(against)) - expected)));
  }
}
