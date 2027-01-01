// Brings traders together, runs their matches and tells each of them what's
// happening. Someone is only ever in one place: waiting for others, deciding on
// an offer, in a friend's room, or in a match.
import { randomBytes } from "node:crypto";
import { FEES, GROUPS, HIGH_FROM, Problem, agreedFee, evaluationFor } from "./rules.js";
import { Match } from "./match.js";

const OFFER = 20000; // how long both traders have to agree to an exact size
const ROOM = 30 * 60 * 1000; // how long an invite lasts
const GRACE = 10000; // how long someone can drop off and keep their place
const HIGHEST = 100000; // the largest fee

export class Arena {
  // seconds and lead are only changed by tests.
  constructor(store, { now = Date.now, seconds, lead } = {}) {
    Object.assign(this, { store, now, timing: { seconds, lead } });
    this.places = new Map(); // where each person is: { kind: "wait" | "offer" | "room" | "match", ... }
    this.waits = []; // people looking for others, longest first
    this.offers = new Set();
    this.rooms = new Map(); // by code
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
    send({ t: "place", ...this.where(user) });
    return () => {
      pages.delete(send);
      if (pages.size) return;
      this.pages.delete(user);
      this.gone.set(user, this.now());
    };
  }
  tell(user, message) { for (const send of this.pages.get(user) ?? []) send(message); }
  tellPlace(user) { this.tell(user, { t: "place", ...this.where(user) }); }
  where(user) {
    const place = this.places.get(user);
    if (!place) return { kind: "none" };
    if (place.kind === "match") return { kind: "match", match: place.match.show(user) };
    if (place.kind === "room") return { kind: "room", room: this.showRoom(place.room, user) };
    if (place.kind === "offer") return { kind: "offer", fee: place.offer.fee, terms: evaluationFor(place.offer.fee), ends: place.offer.ends, agreed: place.offer.agreed.has(user) };
    const { most, least, size } = place.wait;
    return { kind: "wait", most, least, size };
  }

  // ---------- Starting ----------

  person(user) { return this.store.get("SELECT id, name, rating, balance FROM users WHERE id = ?", user); }
  free(user) { if (this.places.has(user)) throw new Problem("You're already in an evaluation or waiting for one.", 409); }
  afford(user, fee) { if (this.person(user).balance < fee * 100) throw new Problem("You don't have enough demo credits.", 409); }
  size(size) { if (!GROUPS.includes(size)) throw new Problem("Choose 2, 4, 6 or 10 traders."); return size; }
  fixedFee(fee) { if (!FEES.includes(fee)) throw new Problem("That isn't one of the evaluations."); return fee; }

  // Against practice bots, straight away.
  practice(user, { fee, size = 2 }) {
    this.free(user);
    const larger = Number.isInteger(fee) && fee >= HIGH_FROM && fee <= HIGHEST && size === 2;
    if (!larger) this.fixedFee(fee);
    this.start({ mode: "practice", fee, size: this.size(size), users: [user] });
    return this.where(user);
  }

  // Waits for other people. Up to $100 everyone has chosen the exact fee. Above
  // it, most and least are the sizes they'd take.
  wait(user, { fee, size = 2, most = fee, least = most }) {
    this.free(user);
    const larger = Number.isInteger(most) && most >= HIGH_FROM;
    if (larger) {
      if (size !== 2) throw new Problem("Larger evaluations are one on one.");
      if (!Number.isInteger(least) || least < HIGH_FROM || least > most || most > HIGHEST) throw new Problem("Larger evaluations are whole dollars above $100.");
    } else if (this.fixedFee(most) !== least) throw new Problem("Evaluations of $100 and under have one size.");
    this.afford(user, most);
    const wait = { user, most, least, size: this.size(size), larger };
    this.places.set(user, { kind: "wait", wait });
    this.waits.push(wait);
    if (!this.pages.has(user)) this.gone.set(user, this.now());
    this.pair(wait);
    return this.where(user);
  }
  pair(wait) {
    const same = this.waits.filter((w) => w !== wait && w.larger === wait.larger && w.size === wait.size && agreedFee(w, wait));
    if (same.length < wait.size - 1) return;
    const group = [...same.slice(0, wait.size - 1), wait];
    const fee = wait.larger ? agreedFee(group[0], wait) : wait.most;
    for (const { user } of group) this.stopWaiting(user);
    if (!wait.larger) { this.start({ mode: "people", fee, size: wait.size, users: group.map((w) => w.user) }); return; }
    // Both see the exact fee and say yes before anything is charged.
    const offer = { fee, waits: group, agreed: new Set(), ends: this.now() + OFFER };
    this.offers.add(offer);
    for (const { user } of group) { this.places.set(user, { kind: "offer", offer }); this.tellPlace(user); }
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
      this.start({ mode: "people", fee, size: 2, users: offer.waits.map((w) => w.user) });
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

  openRoom(user, { fee, size = 2 }) {
    this.free(user);
    this.afford(user, this.fixedFee(fee));
    const code = [...randomBytes(12)].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");
    const room = { code, host: user, fee, size: this.size(size), guests: new Set(), ends: this.now() + ROOM };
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
  showRoom(room) {
    return { code: room.code, fee: room.fee, size: room.size, terms: evaluationFor(room.fee, room.size), host: this.person(room.host).name, names: [room.host, ...room.guests].map((id) => this.person(id).name) };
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
    const poor = users.filter((id) => this.person(id).balance < room.fee * 100);
    if (poor.includes(user)) this.afford(user, room.fee);
    if (poor.length) { for (const id of poor) this.leave(id); throw new Problem("Someone no longer had enough demo credits, so they've left.", 409); }
    this.closeRoom(room, false);
    this.start({ mode: "friends", fee: room.fee, size: room.size, users });
    return this.where(user);
  }
  closeRoom(room, tell = true) {
    this.rooms.delete(room.code);
    for (const id of [room.host, ...room.guests]) { this.places.delete(id); if (tell) this.tellPlace(id); }
  }

  // ---------- Matches ----------

  start({ mode, fee, size, users }) {
    const people = users.map((id) => this.person(id));
    const poor = people.filter((p) => p.balance < fee * 100);
    if (poor.length) {
      if (users.length === 1) this.afford(users[0], fee);
      for (const id of users) this.tellPlace(id);
      throw new Problem("Someone no longer had enough demo credits. Nobody was charged.", 409);
    }
    const bots = Match.botsFor(people, size);
    const now = this.now();
    const id = this.store.openMatch({ mode, fee: fee * 100, size, started: now, players: people, bots: bots.map((b) => b.name) });
    const match = new Match({ id, mode, fee, size, users: people, bots, now: this.now(), ...this.timing });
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
    const match = this.playing(user);
    const before = match.players.get(user).ticks, state = match.act(user, this.now(), work);
    this.report(match, match.players.get(user), before);
    return state;
  }
  // Sends a trader the prices they've just reached, and where they now stand.
  report(match, player, before) {
    const { news } = player;
    if (player.ticks === before && !news.length) return;
    player.news = [];
    this.tell(player.user.id, { t: "bars", bars: match.chart.bars.slice(before, player.ticks), you: player.state(), news });
  }
  finish(match) {
    const seats = match.results();
    this.store.closeMatch(match.id, seats);
    this.matches.delete(match);
    for (const seat of seats) {
      if (seat.id === null || seat.left) continue;
      this.places.delete(seat.id);
      this.tell(seat.id, { t: "result", match: match.id, result: seat.result, payment: seat.payment / 100, balance: this.store.balance(seat.id) / 100, rating: seat.rating,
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
      const player = place.match.players.get(user);
      player.catchUp(Math.min(this.now(), place.match.ends));
      player.left = true;
      this.places.delete(user);
    }
    this.tellPlace(user);
  }

  // Call several times a second.
  step() {
    const now = this.now(), score = now - this.scored >= 1000;
    if (score) this.scored = now;
    for (const match of this.matches) {
      // One broken match must not stop the others.
      try {
        const before = new Map([...match.players.values()].map((p) => [p, p.ticks]));
        const over = match.step(now);
        for (const [player, ticks] of before) if (!player.left) this.report(match, player, ticks);
        if (over) this.finish(match);
        else if (score && now >= match.starts) for (const p of match.players.values()) if (!p.left) this.tell(p.user.id, { t: "scores", traders: match.scores() });
      } catch (error) { this.fail(match, error); }
    }
    for (const offer of this.offers) if (now >= offer.ends) this.drop(offer);
    for (const room of [...this.rooms.values()]) if (now >= room.ends) this.closeRoom(room);
    // Someone who has gone loses their place, but not a match they've paid for.
    for (const [user, since] of this.gone) {
      if (now - since < GRACE) continue;
      this.gone.delete(user);
      if (this.places.get(user)?.kind !== "match") this.leave(user);
    }
  }
  // Calls a match off and gives every fee back.
  fail(match, error) {
    console.error(`Match ${match.id} failed:`, error);
    this.matches.delete(match);
    for (const [id, player] of match.players) if (!player.left) { this.places.delete(id); this.tell(id, { t: "void" }); this.tellPlace(id); }
    this.store.refund(match.id);
  }
}
