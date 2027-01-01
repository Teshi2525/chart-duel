import { randomUUID } from './node-shims.js';
import { RULES } from './instruments.js';
import { UserError } from './store.js';

const KEEP_MS = 3_600_000, KEEP = 6; // finished cups stay listed for a while
const LABELS = ['Final', 'Semi-final', 'Quarter-final', 'Round of 16'];

/** Knockout cups: 1v1 matches, the winner goes on. The entry is held until the whole cup is over, so a restart refunds it like any other stake. */
export class Cups {
  constructor(arena) { this.arena = arena; this.all = new Map(); }

  /** The cup this person is still in. One at a time, so two cup matches never overlap. */
  of(userId) { return [...this.all.values()].find((c) => c.state !== 'done' && c.players.some((p) => p.id === userId && !p.out)); }

  create(user, { size, minutes, entry } = {}, now = Date.now()) {
    if (!RULES.cupSizes.includes(size) || !RULES.cupMinutes.includes(minutes)) throw new UserError('Pick a cup type');
    if (!Number.isInteger(entry) || entry % 100 || entry < RULES.minStake || entry > RULES.maxStake) throw new UserError('Entries run from $10 to $50,000');
    const cup = { id: randomUUID(), size, minutes, entry, state: 'open', players: [], rounds: [], nextAt: null, endedAt: null };
    this.add(user, cup, now);
    this.all.set(cup.id, cup);
    return cup;
  }
  join(user, id, now = Date.now()) {
    const cup = this.all.get(id);
    if (cup?.state !== 'open') throw new UserError('That cup has already started');
    this.add(user, cup, now);
  }
  add(user, cup, now) {
    if (this.of(user.id)) throw new UserError('You are already in a cup. One at a time.');
    this.arena.needPrices(now);
    this.arena.checkSeats(user.id);
    this.arena.store.hold(user.id, cup.entry, now);
    cup.players.push({ id: user.id, name: user.name, bot: !!user.bot, out: false, pnl: 0, place: null, games: [] });
    this.tell(user.id, cup, 'in');
    if (cup.players.length === cup.size) this.start(cup, now);
    this.arena.emit('lobby');
  }
  leave(userId) {
    const cup = this.of(userId);
    if (!cup) throw new UserError('You are not in a cup');
    if (cup.state !== 'open') throw new UserError('The cup has started, so you are in it until you lose');
    this.arena.store.release(userId, cup.entry);
    cup.players = cup.players.filter((p) => p.id !== userId);
    if (!cup.players.length) this.all.delete(cup.id);
    this.tell(userId, cup, 'left');
    this.arena.emit('lobby');
  }
  /** Whoever has waited longest may start before the cup is full. Missing players become free passes. */
  startEarly(userId, now = Date.now()) {
    const cup = this.of(userId);
    if (cup?.state !== 'open' || cup.players[0].id !== userId) throw new UserError('Only the player who opened the cup can start it');
    if (cup.players.length < 3) throw new UserError('A cup needs at least 3 players');
    this.start(cup, now);
    this.arena.emit('lobby');
  }

  start(cup, now) {
    const list = [...cup.players];
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    let slots = 4;
    while (slots < list.length) slots *= 2;
    cup.state = 'live';
    cup.total = Math.log2(slots);
    const passes = list.splice(0, slots - list.length);
    this.draw(cup, [...passes.map((p) => [p]), ...this.pairs(list)], now);
    for (const p of cup.players) this.tell(p.id, cup, 'start');
  }
  pairs(list) { return Array.from({ length: list.length / 2 }, (_, i) => list.slice(i * 2, i * 2 + 2)); }
  draw(cup, pairs, now) {
    // Whoever joined first sits first: that decides a dead tie.
    const seat = (p) => cup.players.indexOf(p);
    cup.rounds.push(pairs.map(([a, b]) => (b ? { players: seat(a) < seat(b) ? [a, b] : [b, a], winner: null, pnls: null, matchId: null } : { players: [a], winner: a, pnls: null, matchId: null })));
    cup.nextAt = now + RULES.cupBreakMs;
  }
  label(cup, round = cup.rounds.length - 1) { return LABELS[cup.total - 1 - round]; }

  tick(now) {
    for (const cup of this.all.values()) {
      if (cup.state === 'done' && now - cup.endedAt > KEEP_MS) this.all.delete(cup.id);
      if (cup.nextAt === null || now < cup.nextAt) continue;
      cup.nextAt = null;
      for (const g of cup.rounds.at(-1)) {
        if (g.winner) continue;
        g.matchId = this.arena.begin({ minutes: cup.minutes, stake: 0, cup: { id: cup.id, label: this.label(cup), entry: cup.entry } }, g.players, now).id;
      }
      this.arena.emit('lobby');
    }
  }

  /** ranked: the two players of a finished cup match, best first. Returns what the result screen needs. */
  finish(match, ranked, now) {
    const cup = this.all.get(match.cup.id), round = cup.rounds.at(-1);
    const g = round.find((x) => x.matchId === match.id), find = (r) => g.players.find((p) => p.id === r.id);
    g.pnls = g.players.map((p) => ranked.find((r) => r.id === p.id).pnl);
    for (const r of ranked) { find(r).pnl += r.pnl; find(r).games.push(...r.games); }
    g.winner = find(ranked[0]);
    const loser = find(ranked[1]);
    loser.out = true;
    loser.place = cup.players.filter((p) => !p.out).length + 1;
    const info = { ...match.cup, final: round.length === 1, next: null, prizes: null };
    if (info.final) info.prizes = this.end(cup, now);
    else {
      info.next = this.label(cup, cup.rounds.length);
      if (round.every((x) => x.winner)) this.draw(cup, this.pairs(round.map((x) => x.winner)), now);
    }
    return info;
  }
  prizes(cup, count = cup.players.length) {
    const pot = cup.entry * count, fee = Math.round(pot * RULES.feeRate), second = Math.floor((pot - fee) * RULES.cupSecond);
    return { pot, fee, paid: [pot - fee - second, second] };
  }
  end(cup, now) {
    const { pot, fee, paid } = this.prizes(cup);
    cup.rounds.at(-1)[0].winner.place = 1;
    // Everyone who lost in the same round shares a place.
    cup.rounds.forEach((round, i) => { for (const g of round) for (const p of g.players) if (p !== g.winner) p.place = 1 + 2 ** (cup.total - 1 - i); });
    this.arena.store.settleMatch({ id: cup.id, ended: now, stake: cup.entry, minutes: cup.minutes, pot, fee, refunded: false, kind: 'cup' },
      cup.players.map((p) => ({ id: p.id, name: p.name, pnl: p.pnl, payout: paid[p.place - 1] ?? 0, won: p.place === 1, place: p.place, games: p.games })));
    Object.assign(cup, { state: 'done', endedAt: now });
    for (const p of cup.players) this.tell(p.id, cup, 'end');
    const done = [...this.all.values()].filter((c) => c.state === 'done').sort((a, b) => b.endedAt - a.endedAt);
    for (const c of done.slice(KEEP)) this.all.delete(c.id);
    return paid;
  }

  tell(id, cup, event) { const p = cup.players.find((x) => x.id === id); if (!p?.bot) this.arena.emit('user', id, { t: 'cup', id: cup.id, event }); }

  view(now = Date.now()) {
    return [...this.all.values()].map((c) => ({
      id: c.id, size: c.size, minutes: c.minutes, entry: c.entry, state: c.state, total: c.total ?? Math.log2(c.size),
      prizes: this.prizes(c, c.state === 'open' ? c.size : c.players.length).paid,
      players: c.players.map((p) => ({ name: p.name, out: p.out, place: p.place })),
      nextIn: c.nextAt === null ? null : Math.max(0, c.nextAt - now), label: c.rounds.length ? this.label(c) : null,
      rounds: c.rounds.map((round) => round.map((g) => {
        const live = this.arena.matches.get(g.matchId);
        return { names: g.players.map((p) => p.name), winner: g.winner?.name ?? null, matchId: live ? g.matchId : null, pnls: g.pnls ?? live?.players.map((p) => p.account.pnl(this.arena.market.prices)) ?? null };
      })),
    }));
  }
}
