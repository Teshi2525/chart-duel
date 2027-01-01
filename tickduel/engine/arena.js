import { EventEmitter } from './node-shims.js';
import { randomUUID } from './node-shims.js';
import { Account } from './engine.js';
import { RULES } from './instruments.js';
import { nextOpen } from './schedule.js';
import { settle } from './settle.js';
import { botTurn } from './bot.js';
import { UserError } from './store.js';

const FEED = 40; // trades a new spectator gets to see
const key = (r) => [r.size, r.minutes, r.stake, r.start, r.startsAt].join('|');

/** Rooms (waiting) and matches (playing). Emits 'lobby', 'user' with (userId, message), and 'end' with (matchId, message for spectators). */
export class Arena extends EventEmitter {
  constructor({ store, market }) {
    super();
    this.store = store;
    this.market = market;
    this.rooms = new Map();
    this.matches = new Map();
    this.seat = new Map(); // userId -> { room } or { match }
  }

  join(user, cfg, now = Date.now()) {
    if (this.seat.has(user.id)) throw new UserError('You already have a seat in a match');
    let room;
    if (cfg?.roomId !== undefined) {
      room = this.rooms.get(cfg.roomId);
      if (!room) throw new UserError('That match just filled up');
    } else {
      const { size, minutes, stake, start } = cfg ?? {};
      if (!RULES.sizes.includes(size) || !RULES.minutes.includes(minutes) || !RULES.starts.includes(start)) throw new UserError('Pick a match type');
      if (!Number.isInteger(stake) || stake % 100 || stake < RULES.minStake || stake > RULES.maxStake) throw new UserError('Stakes run from $10 to $50,000');
      const wanted = { size, minutes, stake, start, startsAt: start === 'now' ? null : nextOpen(start, now) };
      room = [...this.rooms.values()].find((r) => key(r) === key(wanted) && r.players.length < r.size)
        ?? { id: randomUUID(), ...wanted, players: [] };
    }
    if (room.players.length >= room.size) throw new UserError('That match just filled up');
    this.store.hold(user.id, room.stake, now);
    room.players.push({ id: user.id, name: user.name });
    this.rooms.set(room.id, room);
    this.seat.set(user.id, { room });
    if (room.start === 'now' && room.players.length === room.size) this.begin(room, room.players, now);
    else this.tellRoom(room);
    this.emit('lobby');
  }

  leave(userId) {
    const room = this.seat.get(userId)?.room;
    if (!room) throw new UserError('This match has already started');
    this.store.release(userId);
    this.seat.delete(userId);
    room.players = room.players.filter((p) => p.id !== userId);
    if (!room.players.length) this.rooms.delete(room.id);
    this.emit('user', userId, { t: 'left' });
    this.tellRoom(room);
    this.emit('lobby');
  }

  practice(user, minutes, now = Date.now()) {
    if (this.seat.has(user.id)) throw new UserError('You already have a seat in a match');
    if (!RULES.practiceMinutes.includes(minutes)) throw new UserError('Pick a practice length');
    this.begin({ minutes, stake: 0, practice: true }, [{ id: user.id, name: user.name }, { id: 0, name: 'Practice bot', bot: true }], now);
  }

  begin(cfg, players, now) {
    this.rooms.delete(cfg.id);
    const goAt = now + RULES.countdownMs;
    const match = {
      id: randomUUID(), minutes: cfg.minutes, stake: cfg.stake, practice: !!cfg.practice, live: false,
      start: cfg.start ?? 'now', pending: [], shown: [], fresh: [],
      goAt, endsAt: goAt + cfg.minutes * 60_000, nextSample: goAt,
      players: players.map((p) => ({ id: p.id, name: p.name, bot: !!p.bot, account: new Account(), curve: [], emoteAt: 0 })),
    };
    this.matches.set(match.id, match);
    for (const p of match.players) {
      if (p.bot) continue;
      this.seat.set(p.id, { match });
      this.emit('user', p.id, this.matchStart(match, p.id, now));
    }
    return match;
  }

  /** Everything a browser needs to draw the match, including after a refresh. */
  matchStart(match, userId, now = Date.now()) {
    const pot = match.stake * match.players.length;
    return {
      t: 'match', id: match.id, minutes: match.minutes, stake: match.stake, pot,
      prize: pot - Math.round(pot * RULES.feeRate), practice: match.practice,
      goIn: match.goAt - now, endsIn: match.endsAt - now,
      you: match.players.findIndex((p) => p.id === userId),
      players: match.players.map((p) => ({ name: p.name, bot: p.bot })),
    };
  }

  current(userId, now = Date.now()) {
    const s = this.seat.get(userId);
    if (s?.match) return this.matchStart(s.match, userId, now);
    return s?.room ? { t: 'waiting', room: this.roomView(s.room) } : null;
  }

  liveSeat(userId, now) {
    const match = this.seat.get(userId)?.match;
    if (!match) throw new UserError('You are not in a match');
    if (!match.live) throw new UserError('Wait for the bell');
    if (now >= match.endsAt) throw new UserError('The match is over');
    return { match, player: match.players.find((p) => p.id === userId) };
  }

  order(userId, { symbol, side, qty }, now = Date.now()) {
    const { match, player } = this.liveSeat(userId, now);
    let fill;
    try { fill = player.account.order(symbol, side, qty, this.market.prices[symbol]); } catch (e) { throw new UserError(e.message); }
    this.record(match, player, fill, now);
    this.emit('user', userId, { t: 'fill', ...fill });
    this.sendState(match, player, now);
  }

  flatten(userId, symbol, now = Date.now()) {
    const { match, player } = this.liveSeat(userId, now);
    const fill = player.account.flatten(symbol, this.market.prices[symbol]);
    if (fill) {
      this.record(match, player, fill, now);
      this.emit('user', userId, { t: 'fill', close: true, ...fill });
    }
    this.sendState(match, player, now);
  }

  emote(userId, emoji, now = Date.now()) {
    const match = this.seat.get(userId)?.match;
    if (!match || !RULES.emotes.includes(emoji)) return;
    const from = match.players.findIndex((p) => p.id === userId);
    if (now - match.players[from].emoteAt < 1200) return;
    match.players[from].emoteAt = now;
    for (const p of match.players) if (!p.bot) this.emit('user', p.id, { t: 'emote', from, emoji });
  }

  sendState(match, player, now) {
    const prices = this.market.prices;
    this.emit('user', player.id, {
      t: 'state', left: Math.max(0, match.endsAt - now),
      pnls: match.players.map((p) => p.account.pnl(prices)), ...player.account.view(prices),
    });
  }

  /** Queues a trade for spectators, who see it once RULES.watchDelayMs has passed. */
  record(match, player, fill, now) {
    match.pending.push({ at: now, who: match.players.indexOf(player), ...fill, pos: player.account.positions[fill.symbol].qty });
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
      t: 'watch', id, minutes: match.minutes, stake: match.stake, pot, prize: pot - Math.round(pot * RULES.feeRate), live: match.live,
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

  tick(now = Date.now()) {
    this.startScheduled(now);
    const prices = this.market.prices;
    for (const match of [...this.matches.values()]) {
      if (!match.live) {
        if (now < match.goAt) continue;
        match.live = true;
        for (const p of match.players) if (!p.bot) this.emit('user', p.id, { t: 'go', endsIn: match.endsAt - now });
        this.emit('lobby');
      }
      if (now >= match.endsAt) { this.finish(match, now); continue; }
      for (const p of match.players) {
        if (p.bot && !p.account.closedOut) botTurn(p, prices, now);
        if (!p.account.closedOut && p.account.pnl(prices) <= -RULES.startingEquity) {
          p.account.flattenAll(prices);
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
      for (const r of group) this.rooms.delete(r.id);
      while (waiting.length) {
        let take = group[0].size;
        if (waiting.length === take + 1 && take > 2) take--; // never strand one player if it can be avoided
        const players = waiting.splice(0, take);
        if (players.length > 1) this.begin({ ...group[0], id: null }, players, now);
        else {
          this.store.release(players[0].id);
          this.seat.delete(players[0].id);
          this.emit('user', players[0].id, { t: 'left', reason: 'No opponent joined before the open, so your stake was returned.' });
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
      if (!p.account.closedOut) p.account.flattenAll(prices);
      p.pnl = p.account.pnl(prices);
      p.curve.push(p.pnl);
    }
    const out = settle(match.players, match.stake);
    const ranked = [...match.players].sort((a, b) => (b.trades > 0) - (a.trades > 0) || b.pnl - a.pnl);
    for (const p of match.players) {
      p.place = 1 + ranked.findIndex((r) => r.pnl === p.pnl && (r.trades > 0) === (p.trades > 0));
      p.payout = out.payouts.get(p.id);
      p.won = out.winners.includes(p.id);
    }
    if (!match.practice) {
      this.store.settleMatch({ id: match.id, ended: now, stake: match.stake, minutes: match.minutes, pot: out.pot, fee: out.fee, refunded: out.refunded }, match.players);
    }
    this.matches.delete(match.id);
    for (const p of match.players) if (!p.bot) this.seat.delete(p.id);
    for (const p of match.players) {
      if (p.bot) continue;
      this.emit('user', p.id, {
        t: 'result', practice: match.practice, stake: match.stake, minutes: match.minutes, size: match.players.length,
        pot: out.pot, fee: out.fee, refunded: out.refunded, split: out.winners.length > 1, you: match.players.indexOf(p),
        players: match.players.map((q) => ({ name: q.name, bot: q.bot, pnl: q.pnl, trades: q.trades, place: q.place, payout: q.payout, won: q.won, curve: q.curve })),
      });
    }
    this.emit('end', match.id, {
      t: 'watchResult', id: match.id, refunded: out.refunded, split: out.winners.length > 1,
      players: match.players.map((q) => ({ pnl: q.pnl, trades: q.trades, place: q.place, payout: q.payout, won: q.won })),
    });
    this.emit('lobby');
  }

  roomView(r) {
    return { id: r.id, size: r.size, minutes: r.minutes, stake: r.stake, start: r.start, startsAt: r.startsAt, players: r.players.map((p) => p.name) };
  }

  tellRoom(room) {
    for (const p of room.players) this.emit('user', p.id, { t: 'waiting', room: this.roomView(room) });
  }

  lobby(now = Date.now()) {
    const prices = this.market.prices;
    return {
      rooms: [...this.rooms.values()].map((r) => this.roomView(r)),
      live: [...this.matches.values()].filter((m) => !m.practice).map((m) => ({
        id: m.id, stake: m.stake, minutes: m.minutes, start: m.start, live: m.live, left: m.endsAt - now,
        players: m.players.map((p) => ({ name: p.name, pnl: p.account.pnl(prices) })),
      })),
      opens: Object.fromEntries(RULES.starts.filter((s) => s !== 'now').map((s) => [s, nextOpen(s, now)])),
    };
  }
}
