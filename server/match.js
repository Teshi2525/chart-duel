// One evaluation, from the first price to the result. Everything that decides it
// happens here, on the server's own live prices. A trader's page only says what
// it wants to do.
import { randomBytes } from "node:crypto";
import { Bot, END_WAIT, HIGH_FROM, LiveMarket, MAX_POSITION, POINTS, Problem, RIVALS, Trader, evaluationFor, timingFor } from "./rules.js";

const LEAD = 3000; // time to load the chart before the clock starts
const PATIENCE = 120000; // how long to wait for the last prices before calling it off
// Everything a trader asks for waits this long, then uses the price of that moment.
// Someone with a faster feed sees a move a little before the server does. By the
// time their order fills, the server has seen it too.
export const DELAY = 500;
const TICK = 0.25; // the smallest step in price
const toTick = (price) => Math.round(price / TICK) * TICK;
const inCents = (dollars) => Math.round(dollars * 100);

class Player {
  constructor(user, match) {
    Object.assign(this, { user, match, left: false, locked: false, news: [] });
    this.trader = new Trader(match.terms);
    this.clearLevels();
  }
  get price() { return this.match.price; }
  get score() { return this.trader.total(this.price); }
  get met() { return !this.left && this.trader.met(this.price); }
  clearLevels() { this.stop = this.target = this.trail = null; }

  // Call on every new price.
  tick() {
    this.checkLevels();
    if (this.trader.checkLimit(this.price)) { this.clearLevels(); this.news.push("limit"); }
  }
  // Closes any trade for good, once they've asked or agreed to end.
  lock() {
    this.trader.flatten(this.price);
    this.clearLevels();
    this.locked = true;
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
    return { price: this.price, position, average, banked, trades, broke, locked: this.locked, score: this.score, stop: this.stop, target: this.target, trail: this.trail };
  }
}

export class Match {
  // users: [{ id, name, rating }]. Bots fill the spots that are left. market is
  // the live one. seconds and lead are only changed by tests.
  constructor({ id, mode, fee, size, money = "demo", users, bots, now, market, seconds, lead = LEAD }) {
    Object.assign(this, { id, mode, fee, size, money, market, over: false, price: market.price, end: null, how: "", larger: fee >= HIGH_FROM });
    this.starts = now + lead;
    const timing = timingFor(fee, this.starts);
    if (seconds) Object.assign(timing, { seconds, ends: this.starts + seconds * 1000 });
    this.ends = timing.ends;
    this.terms = evaluationFor(fee, size, { market: market.id, weekend: timing.weekend });
    this.orders = []; // waiting for their moment, in the order they came
    this.players = new Map(users.map((user) => [user.id, new Player(user, this)]));
    const seed = randomBytes(4).readInt32LE();
    this.bots = bots.map((bot, i) => ({ ...bot, trader: new Bot(market, seed, i, this.terms, { starts: this.starts, seconds: timing.seconds }) }));
  }
  // Practice bots for the empty spots, closest in rating first. Someone playing
  // alone may have chosen them.
  static botsFor(users, size, names = null) {
    if (names) return names.map((name) => RIVALS.find((r) => r.name === name));
    const level = users.reduce((sum, u) => sum + u.rating, 0) / users.length;
    return RIVALS.toSorted((a, b) => Math.abs(a.rating - level) - Math.abs(b.rating - level)).slice(0, size - users.length);
  }
  get playing() { return [...this.players.values()].filter((p) => !p.left); }

  // ---------- Prices ----------

  // A price from after the end never counts.
  hear(bar) {
    if (this.over || bar.time * 1000 >= this.ends) return;
    this.price = bar.close;
    for (const player of this.playing) player.tick();
  }
  // Minutes the server missed. A stop inside one fills at its own level.
  missed(minutes) {
    for (const price of minutes.flatMap((bar, i) => LiveMarket.path(bar, !i, this.ends))) {
      for (const player of this.playing) {
        if (player.stop === null || (this.price - player.stop) * (price - player.stop) >= 0) continue;
        const before = this.price;
        this.price = player.stop;
        player.tick();
        this.price = before;
      }
      this.price = price;
      for (const player of this.playing) player.tick();
    }
  }

  // Runs something a trader asked for, DELAY after they asked. Gives a promise
  // of how they stand afterwards, or of why it didn't happen.
  ask(user, now, work) {
    return new Promise((resolve, reject) => {
      if (this.orders.filter((o) => o.user === user).length >= 20) throw new Problem("Too many orders at once. Wait a moment.", 429);
      if (this.over || now >= this.ends) throw new Problem("That evaluation has ended.", 409);
      this.orders.push({ user, work, resolve, reject, due: now + DELAY });
    });
  }
  // Does everything that's due. Call it before taking a new price, because that
  // one came after them.
  fill(now) {
    while (this.orders.length && this.orders[0].due <= now) {
      const { user, work, resolve, reject, due } = this.orders.shift();
      try {
        if (due >= this.ends) throw new Problem("Time ran out before that went through.", 409);
        resolve(this.act(user, now < this.ends ? now : due, work));
      } catch (error) { reject(error); }
    }
  }
  // Nothing more can happen, so whoever is still waiting is told.
  drop() { for (const { reject } of this.orders.splice(0)) reject(new Problem("The evaluation ended before that went through.", 409)); }

  // Runs something at the price right now.
  act(user, now, work) {
    const player = this.players.get(user);
    if (this.over || now >= this.ends || player.left) throw new Problem("That evaluation has ended.", 409);
    if (now < this.starts) throw new Problem("It hasn't started yet.", 409);
    if (!this.market.ok(now)) throw new Problem("Waiting for live prices. Try again in a few seconds.", 503);
    if (player.locked) throw new Problem("You've asked to end, so you can't trade any more in this evaluation.", 409);
    work(player);
    return player.state();
  }
  // Brings the bots up to date. Returns true when time is up, or nobody is left.
  // Without the last prices nobody can be judged, so it waits, then gives up.
  step(now) {
    if (!this.playing.length) return true;
    if (!this.market.ok(now)) {
      if (now > this.ends + PATIENCE) throw new Error("live prices stopped");
      return false;
    }
    // A second behind, so late prices reach them in the right place.
    for (const { trader } of this.bots) trader.run(now >= this.ends ? this.ends : now - 1000);
    if (this.larger && now < this.ends) this.botEnds(now);
    return now >= this.ends;
  }

  // ---------- Ending a larger one early ----------

  // The one who asks stops trading. The other has 60 minutes, or what's left of
  // the session, to carry on or accept.
  askToEnd(player, now) {
    if (!this.larger) throw new Problem("Only evaluations over $100 can end early.", 409);
    if (this.end) throw new Problem("The other trader has already asked to end. You can accept.", 409);
    player.lock();
    this.end = { by: player.user.name, id: player.user.id };
    this.ends = Math.min(this.ends, now + END_WAIT);
    this.agree(now);
  }
  accept(player, now) {
    if (!this.end) throw new Problem("Nobody has asked to end.", 409);
    player.lock();
    this.agree(now);
  }
  // It ends at once when everyone still here has asked or accepted.
  agree(now) {
    if (!this.end || !this.playing.every((p) => p.locked) || !this.bots.every((b) => b.trader.locked)) return;
    this.ends = Math.min(this.ends, now);
    this.how = "agreed";
  }
  // What a practice bot does about it, every 5 seconds. The same as the website.
  botEnds(now) {
    if (now - (this.thought ?? 0) < 5000) return;
    this.thought = now;
    for (const { name, trader } of this.bots) {
      if (trader.locked) continue;
      if (Math.random() >= (this.end ? (trader.passed ? 0.2 : 0.0007) : trader.passed ? 0.004 : 0)) continue;
      trader.flatten(trader.price);
      trader.locked = true;
      if (!this.end) { this.end = { by: name, id: null }; this.ends = Math.min(this.ends, now + END_WAIT); }
      this.agree(now);
    }
  }

  // ---------- What a page is told ----------

  // In a larger evaluation nobody is sent anyone else's balance until it's over.
  scores(user) {
    const seen = (id, score) => (this.larger && id !== user ? null : score);
    return [...[...this.players.values()].map((p) => ({ name: p.user.name, you: p.user.id === user, score: seen(p.user.id, p.score), left: p.left })),
      ...this.bots.map((b) => ({ name: b.name, bot: true, score: seen(null, b.trader.score), left: false }))];
  }
  ending(user) { return this.end && { by: this.end.by, you: this.end.id === user, ends: this.ends }; }
  // What a page needs to join in, or to come back after losing its connection.
  show(user) {
    const { id, mode, fee, size, money, terms, starts, ends } = this;
    return { id, mode, fee, size, money, market: this.market.id, terms, starts, ends, ending: this.ending(user), traders: this.scores(user), you: this.players.get(user).state() };
  }

  // Everyone's result. Payments are in cents.
  results() {
    this.over = true;
    const seats = [...[...this.players.values()].map((p) => ({ id: p.user.id, name: p.user.name, rating: p.user.rating, left: p.left, broke: p.trader.broke, score: p.score, met: p.met, rules: p.trader.rules(p.price) })),
      ...this.bots.map((b) => ({ id: null, name: b.name, rating: b.rating, left: false, broke: b.trader.broke, score: b.trader.score, met: b.trader.passed }))];
    const passers = seats.filter((s) => s.met), best = Math.max(...passers.map((s) => s.score));
    const first = passers.filter((s) => s.score === best).length;
    const placed = (s) => (!s.met || s.score < best ? "Lost" : first > 1 ? "Tied" : "Won");
    return seats.map((s) => {
      const result = placed(s);
      // Traders who tie for the highest profit share a reward.
      const payment = { Won: inCents(this.terms.reward), Tied: Math.floor(inCents(this.terms.shared) / first), Lost: 0 }[result];
      return { id: s.id, name: s.name, score: inCents(s.score), met: s.met, left: s.left, broke: s.broke, rules: s.rules, result, payment,
        points: s.left ? 0 : POINTS.match + (result === "Won" ? POINTS.win : 0),  rating: this.mode === "friends" ? s.rating : Match.rate(s, seats.filter((o) => o !== s)) };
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
