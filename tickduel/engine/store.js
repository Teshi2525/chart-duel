/** The browser-only version's stand-in for the server's database: one player, kept in this browser. Same methods as server/store.js. */
import { RULES } from './instruments.js';
import { WEEK, makeBoard, weekStart, weekWinners } from './race.js';

const KEY = 'tickduel-save';
const DAY = 86_400_000;
const WELCOME = 100_000_00, TOPUP_TO = 10_000_00, TOPUP_BELOW = 1_000_00;
const ME = 1;

export class UserError extends Error {}

export class Store {
  constructor() {
    this.data = { me: null, holds: {}, mine: [], wins: [], table: {} };
    this.tab = crypto.randomUUID();
    this.releaseAll(); // a match can't survive closing the page, so the stakes come back
  }
  /** Read again before every change, because the site can be open in two tabs. */
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY));
      if (d && Array.isArray(d.mine) && Array.isArray(d.wins) && d.table) this.data = { holds: {}, ...d };
    } catch { /* blocked or damaged: keep what this page has */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* storage is blocked or full: play on without saving */ } }

  register(name) {
    this.load();
    if (typeof name !== 'string' || !/^[A-Za-z0-9_]{3,16}$/.test(name)) throw new UserError('Use 3 to 16 letters, numbers or underscores for your name');
    if (/^bot_/i.test(name)) throw new UserError('Names that start with Bot_ are for bots');
    if (name in {}) throw new UserError('That name is taken');
    this.data.me = { name, balance: WELCOME, maxStake: null, lossLimit: null, pending: null, excludedUntil: 0 };
    this.save();
    return ME;
  }
  held() { return Object.values(this.data.holds).reduce((n, v) => n + v, 0); }
  sessionUser() { return this.data.me ? ME : null; }

  user(id, now = Date.now()) {
    this.load();
    const u = this.data.me, held = this.held();
    if (!u || id !== ME) return null;
    if (u.pending?.at <= now) { Object.assign(u, { maxStake: u.pending.maxStake, lossLimit: u.pending.lossLimit, pending: null }); this.save(); }
    return {
      id: ME, name: u.name, balance: u.balance, held, maxStake: u.maxStake, lossLimit: u.lossLimit, pending: u.pending,
      excludedUntil: u.excludedUntil > now ? u.excludedUntil : 0, canTopUp: held === 0 && u.balance < TOPUP_BELOW,
      stats: { played: 0, won: 0, net: 0, ...this.data.table[u.name] },
    };
  }

  hold(id, stake, now = Date.now()) {
    if (id !== ME) return;
    const u = this.user(id, now);
    if (u.excludedUntil) throw new UserError('You are taking a break from matches');
    if (u.maxStake !== null && stake > u.maxStake) throw new UserError('That is above your own stake limit');
    if (u.lossLimit !== null && this.data.mine.reduce((n, m) => n + (m.ended > now - DAY ? m.stake - m.payout : 0), 0) + u.held + stake > u.lossLimit) throw new UserError('That could take you past your 24-hour loss limit');
    if (u.balance < stake) throw new UserError('Not enough play money for that stake');
    this.data.me.balance -= stake;
    this.data.holds[this.tab] = (this.data.holds[this.tab] ?? 0) + stake;
    this.save();
  }
  /** Takes one stake out of what this page holds. False if it is no longer there: opening the site in another tab gives every stake back. */
  unhold(stake) {
    const now = this.data.holds[this.tab] ?? 0;
    if (now < stake) return false;
    this.data.holds[this.tab] = now - stake;
    return true;
  }
  release(id, stake) {
    this.load();
    if (id !== ME || !this.unhold(stake)) return;
    this.data.me.balance += stake;
    this.save();
  }
  releaseAll() {
    this.load();
    const back = this.held() + (this.data.held ?? 0); // `held` is how earlier versions saved it
    if (this.data.me) this.data.me.balance += back;
    this.data.holds = {};
    delete this.data.held;
    if (back) this.save();
  }

  settleMatch(match, rows) {
    this.load();
    const d = this.data;
    d.log = (d.log ?? []).filter((g) => g.ended >= weekStart(match.ended) - WEEK).slice(-1500);
    if (!match.refunded) d.log.push({ ended: match.ended, stake: match.stake, players: rows.map((r) => ({ name: r.name, payout: r.payout, won: r.won })) });
    for (const r of rows) {
      const t = (d.table[r.name] ??= { played: 0, won: 0, net: 0 });
      t.played++; t.won += Number(r.won); t.net += r.payout - match.stake;
      if (r.won) d.wins.unshift({ name: r.name, pnl: r.pnl, payout: r.payout, stake: match.stake, minutes: match.minutes, ended: match.ended, kind: match.kind });
      if (r.id !== ME) continue;
      if (!this.unhold(match.stake)) continue; // another tab already gave this stake back
      d.me.balance += r.payout;
      d.mine.unshift({ id: match.id, ended: match.ended, stake: match.stake, minutes: match.minutes, size: rows.length, refunded: match.refunded, kind: match.kind, pnl: r.pnl, payout: r.payout, won: r.won, place: r.place, versus: rows.filter((x) => x !== r).map((x) => x.name).join(', ') });
    }
    d.wins.length = Math.min(d.wins.length, 12);
    d.mine.length = Math.min(d.mine.length, 200);
    this.save();
  }

  topUp(id) {
    if (!this.user(id).canTopUp) throw new UserError('You can top up when you have under $1,000 and no open match');
    this.data.me.balance = TOPUP_TO;
    this.save();
  }
  setLimits(id, { maxStake, lossLimit }, now = Date.now()) {
    for (const v of [maxStake, lossLimit]) if (v !== null && (!Number.isSafeInteger(v) || v < 0)) throw new UserError('Enter a whole dollar amount, or leave it empty');
    const u = this.user(id, now), tighter = (next, cur) => next !== null && (cur === null || next <= cur);
    const stake = tighter(maxStake, u.maxStake) ? maxStake : u.maxStake, loss = tighter(lossLimit, u.lossLimit) ? lossLimit : u.lossLimit;
    Object.assign(this.data.me, { maxStake: stake, lossLimit: loss, pending: stake !== maxStake || loss !== lossLimit ? { at: now + DAY, maxStake, lossLimit } : null });
    this.save();
  }
  exclude(id, days, now = Date.now()) {
    if (![1, 7, 30, 180].includes(days)) throw new UserError('Choose how long to take a break');
    this.data.me.excludedUntil = Math.max(this.data.me.excludedUntil, now + days * DAY);
    this.save();
  }

  /** Only counts what happened while this page was open: there is no server that sees everyone. */
  board(me, now = Date.now()) {
    this.load();
    const d = this.data, start = weekStart(now);
    return makeBoard({ me, now, week: (d.log ?? []).filter((g) => g.ended >= start), all: this.leaderboard(Infinity), last: d.paidWeek?.start === start - WEEK ? d.paidWeek.winners : [] });
  }
  settleWeek(now = Date.now()) {
    this.load();
    const d = this.data, start = weekStart(now) - WEEK;
    if (!d.me || d.paidWeek?.start >= start) return [];
    const winners = weekWinners((d.log ?? []).filter((g) => g.ended >= start && g.ended < start + WEEK), RULES.weekPrizes);
    d.paidWeek = { start, winners };
    const mine = winners.filter((w) => w.name === d.me.name).map((w) => ({ id: ME, ...w }));
    for (const w of mine) d.me.balance += w.amount;
    this.save();
    return mine;
  }

  history(skip = 0) { return { rows: this.data.mine.slice(skip, skip + 50), more: this.data.mine.length > skip + 50 }; }
  leaderboard(count = 20) { return Object.entries(this.data.table).map(([name, t]) => ({ name, ...t })).sort((a, b) => b.net - a.net).slice(0, count); }
  recentWins() { return this.data.wins; }
}
