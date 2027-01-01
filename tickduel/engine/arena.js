import { EventEmitter } from './node-shims.js';
import { randomUUID } from './node-shims.js';
import { Account } from './engine.js';
import { RULES } from './instruments.js';
import { nextOpen } from './schedule.js';
import { settle } from './settle.js';
import { botTurn } from './bot.js';
import { UserError } from './store.js';
import { Cups } from './cups.js';

const FEED = 40; // trades a new spectator gets to see
const DOWN_MAX_MS = 20_000; // how long a match waits for lost prices before everyone gets their stake back
const LOG_MAX = 2000; // trades kept per player and match
const key = (r) => [r.size, r.minutes, r.stake, r.start, r.startsAt].join('|');

/** Rooms (waiting) and matches (playing). Emits 'lobby', 'user' with (userId, message), and 'end' with (matchId, message for spectators). */
export class Arena extends EventEmitter {
  constructor({ store, market }) {
    super();
    this.store = store;
    this.market = market;
    this.rooms = new Map();
    this.matches = new Map();
    this.cups = new Cups(this);
    this.seats = new Map(); // userId -> Set of the rooms and matches this person is in
    // Matches booked for a market open survive a restart.
    for (const room of store.booked?.() ?? []) { this.rooms.set(room.id, room); for (const p of room.players) this.sit(p.id, room); }
  }

  /** Is anything waiting, booked or being played? */
  get busy() { return this.rooms.size > 0 || this.matches.size > 0 || [...this.cups.all.values()].some((c) => c.state !== 'done'); }

  mine(userId) { return [...this.seats.get(userId) ?? []]; }
  sit(userId, game) { if (!this.seats.has(userId)) this.seats.set(userId, new Set()); this.seats.get(userId).add(game); }
  stand(userId, game) { const set = this.seats.get(userId); set?.delete(game); if (set && !set.size) this.seats.delete(userId); }
  checkSeats(userId) { if (this.mine(userId).length + (this.cups.of(userId) ? 1 : 0) >= RULES.maxSeats) throw new UserError(`You can be in ${RULES.maxSeats} games at once. Finish or leave one first.`); }

  /** Nothing starts and no order fills on old prices. */
  needPrices(now) { if (this.market.ok && !this.market.ok(now)) throw new UserError('Live prices are paused. Try again in a moment.'); }

  join(user, cfg, now = Date.now()) {
    if (cfg?.start === 'now' || cfg?.roomId !== undefined) this.needPrices(now);
    this.checkSeats(user.id);
    const own = this.mine(user.id);
    let room;
    if (cfg?.roomId !== undefined) {
      room = this.rooms.get(cfg.roomId);
      if (!room) throw new UserError('That match just filled up');
    } else {
      const { size, minutes, stake, start } = cfg ?? {};
      if (!RULES.sizes.includes(size) || !RULES.minutes.includes(minutes) || !RULES.starts.includes(start)) throw new UserError('Pick a match type');
      if (!Number.isInteger(stake) || stake % 100 || stake < RULES.minStake || stake > RULES.maxStake) throw new UserError('Stakes run from $10 to $50,000');
      const wanted = { size, minutes, stake, start, startsAt: start === 'now' ? null : nextOpen(start, now) };
      const open = [...this.rooms.values()].filter((r) => !r.private && key(r) === key(wanted) && r.players.length < r.size);
      // Rooms with the same settings can end up in one match, so one person never sits in two of them.
      if (cfg.invite !== true && own.some((g) => this.rooms.has(g.id) && !g.private && key(g) === key(wanted))) throw new UserError('You already wait for a match like this. Pick another stake, length or size.');
      // An invite is a room of its own, which only people with its link can find.
      room = cfg.invite === true && start === 'now' ? { id: randomUUID(), ...wanted, private: true, players: [] } : open[0] ?? { id: randomUUID(), ...wanted, players: [] };
    }
    if (own.includes(room)) throw new UserError('You already have a seat in this match');
    if (room.startsAt !== null && own.some((g) => g !== room && this.rooms.has(g.id) && key(g) === key(room))) throw new UserError('You already booked a match like this at that open');
    if (room.players.length >= room.size) throw new UserError('That match just filled up');
    this.store.hold(user.id, room.stake, now);
    room.players.push({ id: user.id, name: user.name });
    this.rooms.set(room.id, room);
    this.sit(user.id, room);
    this.saveBooking(room);
    if (room.start === 'now' && room.players.length === room.size) this.begin(room, room.players, now);
    else this.tellRoom(room);
    this.emit('lobby');
  }

  leave(userId, roomId) {
    const room = this.mine(userId).find((g) => g.id === roomId && this.rooms.has(g.id));
    if (!room) throw new UserError('This match has already started');
    room.players = room.players.filter((p) => p.id !== userId);
    if (!room.players.length) this.rooms.delete(room.id);
    this.saveBooking(room);
    this.store.release(userId, room.stake);
    this.stand(userId, room);
    this.emit('user', userId, { t: 'left', id: room.id });
    this.tellRoom(room);
    this.emit('lobby');
  }
  saveBooking(room) { if (room.startsAt !== null) this.store.saveBooking?.(room, this.rooms.has(room.id)); }

  /** What someone who opened an invite link gets to see. */
  invited(id) {
    const room = this.rooms.get(id);
    if (!room) throw new UserError("That invite isn't open any more. Ask your friend for a new link.");
    return { from: room.players[0].name, size: room.size, minutes: room.minutes, stake: room.stake };
  }

  /** Gives up every seat that hasn't started. With keepBooked, seats at a market open stay: those can be days away. With keepInvites, so do invites that wait for a friend. */
  leaveAll(userId, { keepBooked = false, keepInvites = false } = {}) {
    for (const g of this.mine(userId)) if (this.rooms.has(g.id) && !(keepBooked && g.startsAt !== null) && !(keepInvites && g.private)) this.leave(userId, g.id);
    if (this.cups.of(userId)?.state === 'open') this.cups.leave(userId);
  }

  practice(user, minutes, now = Date.now()) {
    this.needPrices(now);
    this.checkSeats(user.id);
    if (!RULES.practiceMinutes.includes(minutes)) throw new UserError('Pick a practice length');
    this.begin({ minutes, stake: 0, practice: true }, [{ id: user.id, name: user.name }, { id: 0, name: 'Practice bot', bot: true }], now);
  }

  begin(cfg, players, now) {
    this.rooms.delete(cfg.id);
    const goAt = now + RULES.countdownMs;
    const match = {
      id: randomUUID(), minutes: cfg.minutes, stake: cfg.stake, practice: !!cfg.practice, cup: cfg.cup ?? null, live: false,
      start: cfg.start ?? 'now', group: cfg.group, pending: [], shown: [], fresh: [],
      goAt, endsAt: goAt + cfg.minutes * 60_000, nextSample: goAt,
      players: players.map((p) => ({ id: p.id, name: p.name, bot: !!p.bot, account: new Account(), log: [], curve: [], emoteAt: 0 })),
    };
    this.matches.set(match.id, match);
    for (const p of match.players) {
      if (p.bot) continue;
      const from = this.mine(p.id).find((g) => this.fromRoom(cfg, g));
      if (from) this.stand(p.id, from);
      this.sit(p.id, match);
      this.emit('user', p.id, { ...this.matchStart(match, p.id, now), from: from?.id });
    }
    return match;
  }

  /** Everything a browser needs to draw the match, including after a refresh. */
  matchStart(match, userId, now = Date.now()) {
    const pot = match.stake * match.players.length;
    return {
      t: 'match', id: match.id, minutes: match.minutes, stake: match.stake, pot,
      prize: pot - Math.round(pot * RULES.feeRate), practice: match.practice, cup: match.cup,
      goIn: match.goAt - now, endsIn: match.endsAt - now,
      you: match.players.findIndex((p) => p.id === userId),
      players: match.players.map((p) => ({ name: p.name, bot: p.bot })),
    };
  }

  /** The room a match grew out of. At an open it can be any of the pooled ones. */
  fromRoom(cfg, game) { return game === cfg || !!cfg.pool?.includes(game); }

  /** Every seat this person has, for a page that just connected. */
  current(userId, now = Date.now()) {
    const games = this.mine(userId), playing = (g) => this.matches.has(g.id);
    return { t: 'seats', rooms: games.filter((g) => !playing(g)).map((r) => this.roomView(r)), matches: games.filter(playing).map((m) => this.matchStart(m, userId, now)) };
  }

  liveSeat(userId, id, now) {
    const match = this.mine(userId).find((g) => g.id === id && this.matches.has(id));
    if (!match) throw new UserError('You are not in a match');
    if (!match.live) throw new UserError('Wait for the bell');
    if (now >= match.endsAt) throw new UserError('The match is over');
    this.needPrices(now);
    return { match, player: match.players.find((p) => p.id === userId) };
  }

  order(userId, { id, symbol, side, qty }, now = Date.now()) {
    const { match, player } = this.liveSeat(userId, id, now);
    let fill;
    try { fill = player.account.order(symbol, side, qty, this.market.prices[symbol]); } catch (e) { throw new UserError(e.message); }
    this.record(match, player, fill, now);
    this.emit('user', userId, { t: 'fill', id: match.id, ...fill });
    this.sendState(match, player, now);
  }

  flatten(userId, id, symbol, now = Date.now()) {
    const { match, player } = this.liveSeat(userId, id, now);
    const fill = player.account.flatten(symbol, this.market.prices[symbol]);
    if (fill) {
      this.record(match, player, fill, now);
      this.emit('user', userId, { t: 'fill', id: match.id, close: true, ...fill });
    }
    this.sendState(match, player, now);
  }

  emote(userId, id, emoji, now = Date.now()) {
    const match = this.mine(userId).find((g) => g.id === id && this.matches.has(id));
    if (!match || !RULES.emotes.includes(emoji)) return;
    const from = match.players.findIndex((p) => p.id === userId);
    if (now - match.players[from].emoteAt < 1200) return;
    match.players[from].emoteAt = now;
    for (const p of match.players) if (!p.bot) this.emit('user', p.id, { t: 'emote', id: match.id, from, emoji });
  }

  sendState(match, player, now) {
    const prices = this.market.prices;
    this.emit('user', player.id, {
      t: 'state', id: match.id, left: Math.max(0, match.endsAt - now),
      pnls: match.players.map((p) => p.account.pnl(prices)), ...player.account.view(prices),
    });
  }

  /** Queues a trade for spectators, who see it once RULES.watchDelayMs has passed. */
  record(match, player, fill, now) {
    this.log(match, player, fill, now);
    match.pending.push({ at: now, who: match.players.indexOf(player), ...fill, pos: player.account.positions[fill.symbol].qty });
  }

  /** Kept with the result: milliseconds since the bell, symbol, side, size, price in ticks, and 1 if the clock or the rules closed it. */
  log(match, player, { symbol, side, qty, fill }, now, auto = 0) {
    if (player.log.length < LOG_MAX) player.log.push([now - match.goAt, symbol, side, qty, fill, auto]);
  }

  release(match, now) {
    const due = match.pending.findIndex((f) => f.at > now - RULES.watchDelayMs);
    match.fresh = match.pending.splice(0, due < 0 ? match.pending.length : due);
    match.shown = [...match.shown, ...match.fresh].slice(-FEED);
  }

  /** Everything a spectator's browser needs to draw the match. Practice is private. */
  watchStart(id, now = Date.now()) {
    const match = this.matches.get(id);
    if (!match || match.practice) return null;
    const pot = match.stake * match.players.length;
    return {
      t: 'watch', id, minutes: match.minutes, stake: match.stake, pot, prize: pot - Math.round(pot * RULES.feeRate), cup: match.cup, live: match.live,
      goIn: match.goAt - now, left: match.endsAt - now, feed: match.shown,
      players: match.players.map((p) => ({ name: p.name, pnl: p.account.pnl(this.market.prices), curve: p.curve })),
    };
  }

  watchState(match, now = Date.now()) {
    return {
      t: 'watchState', id: match.id, live: match.live, left: match.endsAt - now, samples: match.players[0].curve.length, feed: match.fresh,
      pnls: match.players.map((p) => p.account.pnl(this.market.prices)),
    };
  }

  /** Without prices everything stands still. If they stay away, or a match should have ended meanwhile, nobody wins or loses. */
  waitForPrices(now) {
    if (!this.market.ok || this.market.ok(now)) { this.downSince = null; return false; }
    this.downSince ??= now;
    for (const match of [...this.matches.values()]) if (this.matches.has(match.id) && (now >= match.endsAt || now - this.downSince > DOWN_MAX_MS)) this.cancel(match);
    return true;
  }
  /** Ends a match, or the whole cup it belongs to, as if it was never played. */
  cancel(match) {
    const cup = match.cup && this.cups.all.get(match.cup.id);
    const all = cup ? [...this.matches.values()].filter((m) => m.cup?.id === cup.id) : [match];
    const reason = `Live prices were lost, so the ${cup ? 'cup' : 'match'} was cancelled.${match.practice ? '' : ' Your stake was returned.'}`;
    if (cup) { this.cups.all.delete(cup.id); for (const p of cup.players) if (!p.bot) this.store.release(p.id, cup.entry); }
    for (const m of all) {
      this.matches.delete(m.id);
      for (const p of m.players) {
        if (p.bot) continue;
        this.stand(p.id, m);
        if (m.stake) this.store.release(p.id, m.stake);
        this.emit('user', p.id, { t: 'left', id: m.id, reason });
      }
      this.emit('end', m.id, { t: 'watchGone', id: m.id });
    }
    if (cup) for (const p of cup.players) this.cups.tell(p.id, cup, 'left');
    this.emit('lobby');
  }

  tick(now = Date.now()) {
    if (this.waitForPrices(now)) return;
    this.startScheduled(now);
    this.cups.tick(now);
    const prices = this.market.prices;
    for (const match of [...this.matches.values()]) {
      if (!match.live) {
        if (now < match.goAt) continue;
        match.live = true;
        for (const p of match.players) if (!p.bot) this.emit('user', p.id, { t: 'go', id: match.id, endsIn: match.endsAt - now });
        this.emit('lobby');
      }
      if (now >= match.endsAt) { this.finish(match, now); continue; }
      for (const p of match.players) {
        if (p.bot && !p.account.closedOut) botTurn(p, prices, now);
        if (!p.account.closedOut && p.account.pnl(prices) <= -RULES.startingEquity) {
          for (const fill of p.account.flattenAll(prices)) this.log(match, p, fill, now, 1);
          p.account.closedOut = true;
        }
      }
      this.sample(match, prices, now);
      this.release(match, now);
      for (const p of match.players) if (!p.bot) this.sendState(match, p, now);
    }
  }

  sample(match, prices, now) {
    if (now < match.nextSample) return;
    match.nextSample += Math.max(500, (match.minutes * 60_000) / 150);
    for (const p of match.players) p.curve.push(p.account.pnl(prices));
  }

  startScheduled(now) {
    const due = [...this.rooms.values()].filter((r) => r.startsAt !== null && r.startsAt <= now);
    if (!due.length) return;
    // Rooms with the same settings are pooled, so two half-empty rooms still get a match.
    for (const group of Map.groupBy(due, key).values()) {
      const waiting = group.flatMap((r) => r.players);
      for (const r of group) { this.rooms.delete(r.id); this.saveBooking(r); }
      while (waiting.length) {
        let take = group[0].size;
        if (waiting.length === take + 1 && take > 2) take--; // never strand one player if it can be avoided
        const players = waiting.splice(0, take);
        if (players.length > 1) this.begin({ ...group[0], id: null, pool: group }, players, now);
        else {
          const [{ id }] = players, room = group.find((r) => this.mine(id).includes(r));
          this.store.release(id, room.stake);
          this.stand(id, room);
          this.emit('user', id, { t: 'left', id: room.id, reason: 'No opponent joined before the open, so your stake was returned.' });
        }
      }
    }
    this.emit('lobby');
  }

  finish(match, now) {
    const prices = this.market.prices;
    for (const p of match.players) {
      // Counted before the closing trades, which the player did not choose to make.
      p.trades = p.account.trades;
      if (!p.account.closedOut) for (const fill of p.account.flattenAll(prices)) this.log(match, p, fill, now, 1);
      p.pnl = p.account.pnl(prices);
      p.curve.push(p.pnl);
      p.games = [{ label: match.cup?.label ?? null, against: match.players.filter((q) => q !== p).map((q) => q.name), pnl: p.pnl, trades: p.log, curve: p.curve }];
    }
    const out = settle(match.players, match.stake);
    const ranked = [...match.players].sort((a, b) => (b.trades > 0) - (a.trades > 0) || b.pnl - a.pnl);
    for (const p of match.players) {
      p.place = 1 + ranked.findIndex((r) => r.pnl === p.pnl && (r.trades > 0) === (p.trades > 0));
      p.payout = out.payouts.get(p.id);
      p.won = out.winners.includes(p.id);
    }
    let cup = null;
    if (match.cup) {
      // Someone has to go through, so the order of the ranking decides even a dead tie.
      cup = this.cups.finish(match, ranked, now);
      ranked.forEach((p, i) => Object.assign(p, { place: i + 1, won: i === 0, payout: cup.prizes?.[i] ?? 0 }));
      out.refunded = false;
      out.winners = [ranked[0].id];
    } else if (!match.practice) {
      this.store.settleMatch({ id: match.id, ended: now, stake: match.stake, minutes: match.minutes, pot: out.pot, fee: out.fee, refunded: out.refunded }, match.players);
    } else {
      for (const p of match.players) if (!p.bot) this.store.savePractice?.({ id: match.id, ended: now, minutes: match.minutes }, p);
    }
    this.matches.delete(match.id);
    for (const p of match.players) if (!p.bot) this.stand(p.id, match);
    for (const p of match.players) {
      if (p.bot) continue;
      this.emit('user', p.id, {
        t: 'result', id: match.id, practice: match.practice, cup, stake: match.stake, minutes: match.minutes, size: match.players.length,
        pot: out.pot, fee: out.fee, refunded: out.refunded, split: out.winners.length > 1, you: match.players.indexOf(p),
        players: match.players.map((q) => ({ name: q.name, bot: q.bot, pnl: q.pnl, trades: q.trades, place: q.place, payout: q.payout, won: q.won, curve: q.curve })),
      });
    }
    this.emit('end', match.id, {
      t: 'watchResult', id: match.id, cup, refunded: out.refunded, split: out.winners.length > 1,
      players: match.players.map((q) => ({ pnl: q.pnl, trades: q.trades, place: q.place, payout: q.payout, won: q.won })),
    });
    this.emit('lobby');
  }

  roomView(r) {
    return { id: r.id, size: r.size, minutes: r.minutes, stake: r.stake, start: r.start, startsAt: r.startsAt, private: !!r.private, players: r.players.map((p) => p.name) };
  }

  tellRoom(room) {
    for (const p of room.players) this.emit('user', p.id, { t: 'waiting', room: this.roomView(room) });
  }

  lobby(now = Date.now()) {
    const prices = this.market.prices;
    return {
      rooms: [...this.rooms.values()].filter((r) => !r.private).map((r) => this.roomView(r)),
      live: [...this.matches.values()].filter((m) => !m.practice).map((m) => ({
        id: m.id, stake: m.stake, cup: m.cup, minutes: m.minutes, start: m.start, live: m.live, left: m.endsAt - now,
        players: m.players.map((p) => ({ name: p.name, pnl: p.account.pnl(prices) })),
      })),
      cups: this.cups.view(now),
      opens: Object.fromEntries(RULES.starts.filter((s) => s !== 'now').map((s) => [s, nextOpen(s, now)])),
    };
  }
}
