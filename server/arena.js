// Brings traders together, runs their matches and tells each of them what's
// happening. Someone is only ever in one place: waiting for others, deciding on
// an offer, in a friend's room, or in a match.
import { randomBytes } from "node:crypto";
import { FEES, GROUPS, HIGH_FROM, MARKETS, Problem, RIVALS, agreedFee, evaluationFor, newYork, timingFor } from "./rules.js";
import { CASH, Cash } from "./cash.js";
import { Match } from "./match.js";
import { Store } from "./store.js";

const OFFER = 20000; // how long both traders have to agree to an exact size
const ROOM = 30 * 60 * 1000; // how long an invite lasts
const GRACE = 10000; // how long someone can drop off and keep their place
const HIGHEST = 100000; // the largest fee

export class Arena {
  // markets: the live prices, by id. seconds and lead are only changed by tests.
  constructor(store, { now = Date.now, markets, cash = new Cash(store), seconds, lead } = {}) {
    Object.assign(this, { store, now, markets, cash, timing: { seconds, lead } });
    for (const market of Object.values(markets)) {
      const tell = (work) => (news) => { for (const match of this.matches) if (match.market === market) this.safely(match, () => { work(match, news); this.report(match); }); };
      market.listeners.add({ price: tell((match, bar) => { match.fill(this.now()); match.hear(bar); this.tellPrice(match, bar); }), gap: tell((match, minutes) => match.missed(minutes)) });
    }
    this.places = new Map(); // where each person is: { kind: "wait" | "offer" | "room" | "match", ... }
    this.waits = []; // people looking for others, longest first
    this.offers = new Set();
    this.rooms = new Map(); // by code
    this.groups = new Map(); // the friends each person last played with, so they can go again
    this.matches = new Set();
    this.pages = new Map(); // each person's open connections
    this.gone = new Map(); // when someone's last connection closed
    this.scored = 0;
  }

  // ---------- Connections ----------

  // send(message) delivers to one page. Returns a function to call when it closes.
  connect(user, send) {
    if (!this.pages.has(user)) this.pages.set(user, new Set());
    const pages = this.pages.get(user);
    if (pages.size >= 5) throw new Problem("DualTrading is open in too many tabs.", 429);
    pages.add(send);
    this.gone.delete(user);
    send({ t: "place", now: this.now(), ...this.where(user) });
    return () => {
      pages.delete(send);
      if (pages.size) return;
      this.pages.delete(user);
      this.gone.set(user, this.now());
    };
  }
  tell(user, message) { for (const send of this.pages.get(user) ?? []) send(message); }
  tellPlace(user) { this.tell(user, { t: "place", now: this.now(), ...this.where(user) }); }
  // Where they are, and what's in their wallet, since starting takes the fee.
  where(user) { return { ...this.spot(user), balance: this.store.balance(user) / 100, cash: this.cash.brief(user) }; }
  spot(user) {
    const place = this.places.get(user);
    if (!place) return { kind: "none" };
    if (place.kind === "match") return { kind: "match", match: place.match.show(user) };
    if (place.kind === "room") return { kind: "room", room: this.showRoom(place.room, user) };
    if (place.kind === "offer") return { kind: "offer", fee: place.offer.fee, market: place.offer.market, terms: this.terms(place.offer.fee, 2, place.offer.market), ends: place.offer.ends, agreed: place.offer.agreed.has(user) };
    const { most, least, size, market, money } = place.wait;
    return { kind: "wait", most, least, size, market, money };
  }

  // ---------- Starting ----------

  // With real money there's only one way in: waiting for other people.
  get live() { return this.cash.customers; }
  onlyPeople() { if (this.live) throw new Problem("Evaluations are only against other traders who are waiting, for now.", 403); }

  person(user) { return this.store.get("SELECT id, name, rating, balance, cash FROM users WHERE id = ?", user); }
  has(user, money = "demo") { return this.store.balance(user, money); }
  free(user) { if (this.places.has(user)) throw new Problem("You're already in an evaluation or waiting for one.", 409); }
  afford(user, fee, money = "demo") { if (this.has(user, money) < fee * 100) throw new Problem(Store.short(money), 409); }
  size(size) { if (!GROUPS.includes(size)) throw new Problem("Choose 2, 4, 6 or 10 traders."); return size; }
  fixedFee(fee) { if (!FEES.includes(fee)) throw new Problem("That isn't one of the evaluations."); return fee; }

  market(market) { if (!Object.hasOwn(MARKETS, market)) throw new Problem("Choose nas or btc."); return market; }
  // The most an evaluation could pay, in cents.
  aside(fee, size, market) { return Math.round(this.terms(fee, size, market).shared * 100); }
  terms(fee, size, market) { return evaluationFor(fee, size, { market, weekend: newYork(this.now()).weekend }); }
  // Larger evaluations only start while the session is open, and nothing starts
  // without live prices.
  canStart(fee, market) {
    const { open, opens } = timingFor(fee, this.now());
    if (!open) throw new Problem(`Evaluations over $100 are closed. The next session opens at ${new Date(opens).toISOString()}.`, 409);
    if (!this.markets[market].ok(this.now())) throw new Problem("Waiting for live prices. Try again in a few seconds.", 503);
  }

  // Against practice bots, straight away.
  practice(user, { fee, size = 2, market = "nas", bots = null }) {
    this.onlyPeople();
    this.free(user);
    const larger = Number.isInteger(fee) && fee >= HIGH_FROM && fee <= HIGHEST && size === 2;
    if (!larger) this.fixedFee(fee);
    this.size(size);
    if (bots && !(Array.isArray(bots) && bots.length === size - 1 && new Set(bots).size === bots.length && bots.every((name) => RIVALS.some((r) => r.name === name)))) throw new Problem("Those aren't practice bots.");
    this.start({ mode: "practice", fee, size, market: this.market(market), users: [user], bots });
    return this.where(user);
  }

  // Waits for other people. Up to $100 everyone has chosen the exact fee. Above
  // it, most and least are the sizes they'd take. money is "cash" for the private
  // section, where it's only ever between people who are in there.
  wait(user, { fee, size = 2, most = fee, least = most, market = "nas", money = this.live ? "cash" : "demo" }) {
    this.free(user);
    if (!(this.live ? ["cash"] : ["demo", "cash"]).includes(money)) throw new Problem(this.live ? "Evaluations are paid from your balance." : "Choose demo or cash.");
    if (money === "cash") {
      this.cash.use(user);
      if (most > CASH.MOST_FEE) throw new Problem(`Evaluations here go up to $${CASH.MOST_FEE}.`);
    }
    const larger = Number.isInteger(most) && most >= HIGH_FROM;
    if (larger) {
      if (size !== 2) throw new Problem("Larger evaluations are one on one.");
      if (!Number.isInteger(least) || least < HIGH_FROM || least > most || most > HIGHEST) throw new Problem("Larger evaluations are whole dollars above $100.");
    } else if (this.fixedFee(most) !== least) throw new Problem("Evaluations of $100 and under have one size.");
    this.canStart(most, this.market(market));
    this.afford(user, most, money);
    if (money === "cash" && this.store.fund() < this.aside(most, this.size(size), market)) throw new Problem(Store.NO_FUND, 409);
    const wait = { user, most, least, size: this.size(size), larger, market, money };
    this.places.set(user, { kind: "wait", wait });
    this.waits.push(wait);
    if (!this.pages.has(user)) this.gone.set(user, this.now());
    this.pair(wait);
    return this.where(user);
  }
  pair(wait) {
    const same = this.waits.filter((w) => w !== wait && w.money === wait.money && w.larger === wait.larger && w.size === wait.size && w.market === wait.market && agreedFee(w, wait));
    if (same.length < wait.size - 1) return;
    const group = [...same.slice(0, wait.size - 1), wait];
    const fee = wait.larger ? agreedFee(group[0], wait) : wait.most;
    for (const { user } of group) this.stopWaiting(user);
    if (!wait.larger) { this.start({ mode: "people", fee, size: wait.size, market: wait.market, money: wait.money, users: group.map((w) => w.user) }); return; }
    // Both see the exact fee and say yes before anything is charged.
    const offer = { fee, market: wait.market, waits: group, agreed: new Set(), ends: this.now() + OFFER };
    this.offers.add(offer);
    for (const { user } of group) { this.places.set(user, { kind: "offer", offer }); this.tellPlace(user); }
  }
  // What others in the private section are waiting for.
  openSeats(user) {
    const seats = new Map();
    for (const { most: fee, size, market, money, user: who } of this.waits) {
      if (money !== "cash" || who === user) continue;
      const key = `${fee} ${size} ${market}`;
      seats.set(key, { fee, size, market, waiting: (seats.get(key)?.waiting ?? 0) + 1 });
    }
    return [...seats.values()];
  }
  stopWaiting(user) {
    this.waits = this.waits.filter((w) => w.user !== user);
    this.places.delete(user);
  }

  agree(user, { fee }) {
    const place = this.places.get(user);
    if (place?.kind !== "offer" || place.offer.fee !== fee) throw new Problem("That offer has gone.", 409);
    const { offer } = place;
    offer.agreed.add(user);
    if (offer.agreed.size === offer.waits.length) {
      this.offers.delete(offer);
      for (const w of offer.waits) this.places.delete(w.user);
      this.start({ mode: "people", fee, size: 2, market: offer.market, users: offer.waits.map((w) => w.user) });
    }
    return this.where(user);
  }
  // Someone said no or ran out of time. Whoever said yes goes back to waiting.
  drop(offer, refused = null) {
    this.offers.delete(offer);
    for (const w of offer.waits) this.places.delete(w.user);
    const back = [];
    for (const w of offer.waits) {
      if (w.user !== refused && offer.agreed.has(w.user) && !this.places.has(w.user)) {
        this.places.set(w.user, { kind: "wait", wait: w });
        this.waits.unshift(w);
        back.push(w);
      }
      this.tellPlace(w.user);
    }
    for (const w of back) if (this.waits.includes(w)) this.pair(w); // someone else may suit them
  }

  // ---------- Friends ----------

  openRoom(user, { fee, size = 2, market = "nas" }) {
    this.onlyPeople();
    this.free(user);
    this.afford(user, this.fixedFee(fee));
    const code = [...randomBytes(12)].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");
    const room = { code, host: user, fee, size: this.size(size), market: this.market(market), guests: new Set(), ends: this.now() + ROOM };
    this.rooms.set(code, room);
    this.places.set(user, { kind: "room", room });
    if (!this.pages.has(user)) this.gone.set(user, this.now());
    return this.where(user);
  }
  findRoom(code) {
    const room = typeof code === "string" && this.rooms.get(code);
    if (!room) throw new Problem("That invite has ended. Ask your friend for a new one.", 404);
    return room;
  }
  showRoom(room, user = null) {
    return { code: room.code, mine: room.host === user, fee: room.fee, size: room.size, market: room.market, terms: this.terms(room.fee, room.size, room.market), host: this.person(room.host).name, names: [room.host, ...room.guests].map((id) => this.person(id).name) };
  }
  // fee is what the page showed them, so nobody agrees to a different one.
  joinRoom(user, { code, fee }) {
    const room = this.findRoom(code);
    this.free(user);
    if (fee !== room.fee) throw new Problem("The fee has changed. Open the invite again.", 409);
    if (room.guests.size >= room.size - 1) throw new Problem("That invite is full.", 409);
    this.afford(user, fee);
    room.guests.add(user);
    this.places.set(user, { kind: "room", room });
    if (!this.pages.has(user)) this.gone.set(user, this.now());
    this.tellRoom(room);
    return this.where(user);
  }
  tellRoom(room) { for (const id of [room.host, ...room.guests]) this.tellPlace(id); }
  startRoom(user) {
    const room = this.places.get(user)?.room;
    if (!room || room.host !== user) throw new Problem("Only the person who made the invite can start it.", 403);
    if (!room.guests.size) throw new Problem("Wait for a friend to join.", 409);
    const users = [user, ...room.guests];
    const poor = users.filter((id) => this.has(id) < room.fee * 100);
    if (poor.includes(user)) this.afford(user, room.fee);
    if (poor.length) { for (const id of poor) this.leave(id); throw new Problem("Someone no longer had enough demo credits, so they've left.", 409); }
    this.canStart(room.fee, room.market);
    this.closeRoom(room, false);
    this.start({ mode: "friends", fee: room.fee, size: room.size, market: room.market, users });
    const group = { users, fee: room.fee, size: room.size, market: room.market, code: "" };
    for (const id of users) this.groups.set(id, group);
    return this.where(user);
  }
  // Another evaluation with the same friends. The first to ask makes the invite,
  // and the others land in it. The fee is the one they've all just paid.
  again(user) {
    const group = this.groups.get(user);
    if (!group) throw new Problem("Make a new invite for your friends.", 409);
    const room = this.rooms.get(group.code);
    if (room) return this.joinRoom(user, { code: room.code, fee: room.fee });
    const place = this.openRoom(user, group);
    group.code = place.room.code;
    return place;
  }
  closeRoom(room, tell = true) {
    this.rooms.delete(room.code);
    for (const id of [room.host, ...room.guests]) { this.places.delete(id); if (tell) this.tellPlace(id); }
  }

  // ---------- Matches ----------

  start({ mode, fee, size, market, money = "demo", users, bots: names = null }) {
    this.canStart(fee, market);
    const people = users.map((id) => this.person(id));
    const poor = users.filter((id) => this.has(id, money) < fee * 100);
    if (poor.length) {
      if (users.length === 1) this.afford(users[0], fee);
      for (const id of users) this.tellPlace(id);
      throw new Problem(`Someone no longer had enough ${money === "cash" ? "money" : "demo credits"}. Nobody was charged.`, 409);
    }
    const aside = money === "cash" ? this.aside(fee, size, market) : 0;
    if (aside && this.store.fund() < aside) {
      for (const id of users) this.tellPlace(id);
      throw new Problem(Store.NO_FUND, 409);
    }
    const bots = Match.botsFor(people, size, names);
    const now = this.now();
    const id = this.store.openMatch({ mode, fee: fee * 100, size, money, started: now, players: people, bots: bots.map((b) => b.name), aside });
    const match = new Match({ id, mode, fee, size, money, users: people, bots, market: this.markets[market], now: this.now(), ...this.timing });
    this.matches.add(match);
    for (const user of users) { this.places.set(user, { kind: "match", match }); this.tellPlace(user); }
  }
  // The match this person is trading in.
  playing(user) {
    const place = this.places.get(user);
    if (place?.kind !== "match") throw new Problem("You aren't in an evaluation.", 409);
    return place.match;
  }
  act(user, work) {
    return this.told(user, this.playing(user).act(user, this.now(), work));
  }
  told(user, you) { this.tell(user, { t: "you", you }); return you; } // their other tabs
  // What the pages use. Everyone's orders wait the same short time (see match.js).
  async ask(user, work) { return this.told(user, await this.playing(user).ask(user, this.now(), work)); }
  askLater(user, ending) {
    const match = this.playing(user);
    return match.ask(user, this.now(), (player) => { match[ending](player, this.now()); this.tellEnding(match); }).then(() => match.show(user));
  }
  // Asks to end a larger evaluation early, or accepts when the other has asked.
  askToEnd(user) { return this.ends(user, (match, player) => match.askToEnd(player, this.now())); }
  accept(user) { return this.ends(user, (match, player) => match.accept(player, this.now())); }
  ends(user, work) {
    const match = this.playing(user);
    match.act(user, this.now(), (player) => work(match, player));
    this.tellEnding(match);
    return match.show(user);
  }
  tellEnding(match) {
    match.told = match.end;
    for (const player of match.playing) this.tell(player.user.id, { t: "ending", ...match.ending(player.user.id), state: player.state() });
  }
  tellPrice(match, bar) { for (const { user } of match.playing) this.tell(user.id, { t: "price", price: bar.close, time: bar.time }); }
  // Tells traders when a stop, a target or the loss limit has closed their trade.
  report(match) {
    for (const player of match.playing) {
      if (!player.news.length) continue;
      this.tell(player.user.id, { t: "news", news: player.news, you: player.state() });
      player.news = [];
    }
  }
  finish(match) {
    match.drop();
    const seats = match.results();
    this.store.closeMatch(match.id, seats);
    this.matches.delete(match);
    for (const seat of seats) {
      if (seat.id === null || seat.left) continue;
      this.places.delete(seat.id);
      const { balance, rating, points, played, passed, streak, best_streak: bestStreak } = this.store.get("SELECT balance, rating, points, played, passed, streak, best_streak FROM users WHERE id = ?", seat.id);
      this.tell(seat.id, { t: "result", match: match.id, money: match.money, how: match.how, result: seat.result, payment: seat.payment / 100, rules: seat.rules, broke: seat.broke, gained: seat.points,
        account: { balance: balance / 100, cash: this.cash.brief(seat.id), rating, points, played, passed, streak, bestStreak },
        traders: seats.map((s) => ({ name: s.name, bot: s.id === null, you: s === seat, score: s.score / 100, met: s.met, left: s.left, result: s.result })) });
    }
  }

  // Leaves wherever someone is. Leaving a match early counts as not passing.
  leave(user) {
    const place = this.places.get(user);
    if (!place) return;
    if (place.kind === "wait") this.stopWaiting(user);
    if (place.kind === "offer") { this.drop(place.offer, user); return; }
    if (place.kind === "room") {
      if (place.room.host === user) { this.closeRoom(place.room); return; }
      place.room.guests.delete(user);
      this.places.delete(user);
      this.tellRoom(place.room);
    }
    if (place.kind === "match") {
      place.match.players.get(user).left = true;
      place.match.agree(this.now()); // the one who asked to end may be all that's left
      this.places.delete(user);
    }
    this.tellPlace(user);
  }

  // Call several times a second.
  step() {
    const now = this.now(), score = now - this.scored >= 1000;
    if (score) this.scored = now;
    for (const match of this.matches) this.safely(match, () => {
      match.fill(now);
      const over = match.step(now);
      if (match.end !== (match.told ?? null)) this.tellEnding(match);
      if (over) this.finish(match);
      else if (score && now >= match.starts) for (const { user } of match.playing) this.tell(user.id, { t: "scores", traders: match.scores(user.id) });
    });
    for (const offer of this.offers) if (now >= offer.ends) this.drop(offer);
    for (const room of [...this.rooms.values()]) if (now >= room.ends) this.closeRoom(room);
    // Someone who has gone loses their place, but not a match they've paid for.
    for (const [user, since] of this.gone) {
      if (now - since < GRACE) continue;
      this.gone.delete(user);
      if (this.places.get(user)?.kind !== "match") this.leave(user);
    }
  }
  // One broken match must not stop the others.
  safely(match, work) { try { work(); } catch (error) { this.fail(match, error); } }
  // Calls a match off and gives every fee back.
  fail(match, error) {
    console.error(`Match ${match.id} failed:`, error);
    match.drop();
    this.matches.delete(match);
    for (const [id, player] of match.players) if (!player.left) { this.places.delete(id); this.tell(id, { t: "void" }); this.tellPlace(id); }
    this.store.refund(match.id);
  }
}
