// The database: accounts, balances and results, in SQLite. It's given one that's
// already open, from file.js or cloudflare/worker.js.
//
// Money is kept in whole cents. It only moves through move(), which writes a
// transfer and changes both balances in one step, so nothing can appear or
// vanish. User 0 is the firm: it gives out demo credits, takes fees and pays
// rewards, so it is the only one allowed below zero.
//
// There are two kinds of money, and they never mix: "demo" credits, in balance,
// and the private section's "cash", in cash (see cash.js).
import { Problem } from "./rules.js";

export const FIRM = 0;
const PURSE = { demo: "balance", cash: "cash" };

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    recovery TEXT NOT NULL,
    name_changes INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0 OR id = 0),
    rating INTEGER NOT NULL DEFAULT 1000,
    played INTEGER NOT NULL DEFAULT 0,
    passed INTEGER NOT NULL DEFAULT 0,
    streak INTEGER NOT NULL DEFAULT 0,
    best_streak INTEGER NOT NULL DEFAULT 0,
    points INTEGER NOT NULL DEFAULT 0,
    deposited TEXT NOT NULL DEFAULT '',
    badges TEXT NOT NULL DEFAULT '[]',
    cash INTEGER NOT NULL DEFAULT 0 CHECK (cash >= 0 OR id = 0),
    cash_in INTEGER NOT NULL DEFAULT 0, -- has entered the private section's code
    cash_owner INTEGER NOT NULL DEFAULT 0, -- or the owner's
    cash_agreed TEXT NOT NULL DEFAULT '',
    created INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    expires INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS matches (
    id INTEGER PRIMARY KEY,
    mode TEXT NOT NULL CHECK (mode IN ('practice', 'people', 'friends')),
    fee INTEGER NOT NULL,
    size INTEGER NOT NULL,
    money TEXT NOT NULL CHECK (money IN ('demo', 'cash')),
    state TEXT NOT NULL CHECK (state IN ('running', 'done', 'void')),
    started INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS seats (
    match_id INTEGER NOT NULL REFERENCES matches (id),
    user_id INTEGER REFERENCES users (id),
    name TEXT NOT NULL,
    score INTEGER,
    met INTEGER,
    result TEXT CHECK (result IN ('Won', 'Tied', 'Lost'))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS seats_by_match ON seats (match_id);
  CREATE INDEX IF NOT EXISTS seats_by_user ON seats (user_id);
  -- What people asked to add to or take out of the private section.
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users (id),
    way TEXT NOT NULL CHECK (way IN ('in', 'out')),
    amount INTEGER NOT NULL CHECK (amount > 0),
    coin TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('waiting', 'done', 'cancelled', 'refused')),
    made INTEGER NOT NULL,
    ended INTEGER
  ) STRICT;
  CREATE INDEX IF NOT EXISTS payments_by_user ON payments (user_id);
  -- Each payment's page at Request Network. wallet is who paid in, or who to pay.
  -- tx is where it is on the blockchain, once it's paid.
  CREATE TABLE IF NOT EXISTS pages (
    payment_id INTEGER PRIMARY KEY REFERENCES payments (id),
    request_id TEXT UNIQUE,
    url TEXT,
    wallet TEXT,
    tx TEXT
  ) STRICT;
  -- Whether the cash in here is test or real. It can never change.
  CREATE TABLE IF NOT EXISTS cash_kind (
    only_one INTEGER PRIMARY KEY CHECK (only_one = 1),
    kind TEXT NOT NULL CHECK (kind IN ('test', 'live'))
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS keep_cash_kind BEFORE UPDATE ON cash_kind BEGIN SELECT RAISE(ABORT, 'test money never turns into real money'); END;
  CREATE TRIGGER IF NOT EXISTS keep_cash_mark BEFORE DELETE ON cash_kind BEGIN SELECT RAISE(ABORT, 'test money never turns into real money'); END;
  -- Testers let in from a country the site is closed in (see access.js).
  CREATE TABLE IF NOT EXISTS access (
    token TEXT PRIMARY KEY,
    expires INTEGER NOT NULL
  ) STRICT;
  -- The money rewards are paid from in the private section. The owner puts it in.
  -- Fees never go here. What's in it is the sum of every line.
  CREATE TABLE IF NOT EXISTS fund (
    id INTEGER PRIMARY KEY,
    amount INTEGER NOT NULL CHECK (amount != 0),
    kind TEXT NOT NULL CHECK (kind IN ('added', 'set aside', 'put back')),
    match_id INTEGER REFERENCES matches (id),
    made INTEGER NOT NULL
  ) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS fund_once ON fund (match_id, kind) WHERE match_id IS NOT NULL;
  CREATE TRIGGER IF NOT EXISTS keep_fund BEFORE UPDATE ON fund BEGIN SELECT RAISE(ABORT, 'the fund is permanent'); END;
  CREATE TRIGGER IF NOT EXISTS keep_whole_fund BEFORE DELETE ON fund BEGIN SELECT RAISE(ABORT, 'the fund is permanent'); END;
  CREATE TABLE IF NOT EXISTS transfers (
    id INTEGER PRIMARY KEY,
    from_user INTEGER NOT NULL REFERENCES users (id),
    to_user INTEGER NOT NULL REFERENCES users (id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    money TEXT NOT NULL CHECK (money IN ('demo', 'cash')),
    kind TEXT NOT NULL CHECK (kind IN ('demo', 'fee', 'reward', 'refund', 'deposit', 'withdraw', 'returned')),
    match_id INTEGER REFERENCES matches (id),
    payment_id INTEGER REFERENCES payments (id),
    made INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS transfers_from ON transfers (from_user);
  CREATE INDEX IF NOT EXISTS transfers_to ON transfers (to_user);
  -- One fee and one payment for each person in a match, whatever goes wrong.
  CREATE UNIQUE INDEX IF NOT EXISTS one_fee ON transfers (match_id, from_user) WHERE kind = 'fee';
  CREATE UNIQUE INDEX IF NOT EXISTS one_payment ON transfers (match_id, to_user) WHERE kind IN ('reward', 'refund');
  -- Each payment adds or takes its money once, and can be given back once.
  CREATE UNIQUE INDEX IF NOT EXISTS one_of_each ON transfers (payment_id, kind) WHERE payment_id IS NOT NULL;
  -- The record of what moved can only be added to.
  CREATE TRIGGER IF NOT EXISTS keep_transfers BEFORE UPDATE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers are permanent'); END;
  CREATE TRIGGER IF NOT EXISTS keep_every_transfer BEFORE DELETE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers are permanent'); END;
`;

export class Store {
  constructor(db) {
    this.db = db;
    db.script(SCHEMA);
    this.run("INSERT OR IGNORE INTO users (id, name, name_key, password, recovery, created) VALUES (0, 'DualTrading', 'dualtrading', '', '', ?)", Date.now());
    // Test evaluations from before there was a fund: as if the owner had put in
    // exactly what each one paid, so the books still add up.
    for (const [kind, sign] of [["added", ""], ["set aside", "-"]]) this.run(`INSERT OR IGNORE INTO fund (amount, kind, match_id, made)
      SELECT ${sign}sum(t.amount), '${kind}', t.match_id, max(t.made) FROM transfers t WHERE t.money = 'cash' AND t.kind = 'reward'
      AND NOT EXISTS (SELECT 1 FROM fund WHERE match_id = t.match_id AND kind IN (${kind === "added" ? "'added', 'set aside'" : "'set aside'"})) GROUP BY t.match_id`);
  }
  // Values always go in separately from the SQL, never inside it.
  all(sql, ...values) { return this.db.all(sql, values); }
  get(sql, ...values) { return this.all(sql, ...values)[0]; }
  run(sql, ...values) { return this.db.run(sql, values); }
  close() { this.db.close(); }

  // All of it happens, or none of it. work must not wait for anything.
  together(work) { return this.db.together(work); }

  // Marks what the cash in this database is, and refuses the other kind for good.
  cashIs(kind) {
    const used = this.get("SELECT (SELECT count(*) FROM payments) + (SELECT count(*) FROM fund) + (SELECT count(*) FROM transfers WHERE money = 'cash') AS n").n;
    this.run("INSERT OR IGNORE INTO cash_kind (only_one, kind) VALUES (1, ?)", used ? "test" : kind);
    const is = this.get("SELECT kind FROM cash_kind").kind;
    if (is !== kind) throw new Error(`This database has ${is} money in it, so it can't be used for ${kind} money. Start a new one.`);
  }
  balance(user, money = "demo") { return this.get(`SELECT ${PURSE[money]} AS has FROM users WHERE id = ?`, user).has; }

  // Call inside together().
  move(from, to, amount, kind, match = null, { money = "demo", payment = null } = {}) {
    const purse = PURSE[money];
    if (!purse || !Number.isSafeInteger(amount) || amount <= 0) throw new Error(`Bad amount: ${amount} ${money}`);
    if (from !== FIRM && this.balance(from, money) < amount) throw new Problem(Store.short(money), 409);
    this.run(`UPDATE users SET ${purse} = ${purse} - ? WHERE id = ?`, amount, from);
    this.run(`UPDATE users SET ${purse} = ${purse} + ? WHERE id = ?`, amount, to);
    this.run("INSERT INTO transfers (from_user, to_user, amount, money, kind, match_id, payment_id, made) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", from, to, amount, money, kind, match, payment, Date.now());
  }
  static NO_FUND = "The reward for this one can't be set aside right now, so it can't start. Nobody was charged.";
  static short(money) { return money === "cash" ? "You don't have enough money in your balance." : "You don't have enough demo credits."; }

  // Checks every balance against the transfers. Returns what doesn't add up.
  audit() {
    return Object.entries(PURSE).flatMap(([money, purse]) => this.all(`SELECT id, name, ${purse} AS balance, (SELECT coalesce(sum(amount), 0) FROM transfers WHERE to_user = users.id AND money = ?1)
      - (SELECT coalesce(sum(amount), 0) FROM transfers WHERE from_user = users.id AND money = ?1) AS moved FROM users`, money).filter((row) => row.balance !== row.moved));
  }

  // ---------- Matches ----------

  // ---------- The reward fund ----------

  fund() { return this.get("SELECT coalesce(sum(amount), 0) AS has FROM fund").has; }
  addToFund(amount, kind = "added", match = null) { if (amount) this.run("INSERT INTO fund (amount, kind, match_id, made) VALUES (?, ?, ?, ?)", amount, kind, match, Date.now()); }
  // Once a match is over, puts back what was set aside for it and not paid out.
  settleFund(match, paid) {
    const aside = this.get("SELECT amount FROM fund WHERE match_id = ? AND kind = 'set aside'", match);
    if (!aside) return;
    if (paid > -aside.amount) throw new Error(`Match ${match} would pay more than was set aside`);
    this.addToFund(-aside.amount - paid, "put back", match);
  }

  // Takes every fee at the same moment. players: [{ id, name }], bots: [name].
  // aside: the most it could pay, which leaves the fund before anyone is charged.
  openMatch({ mode, fee, size, money = "demo", started, players, bots, aside = 0 }) {
    return this.together(() => {
      if (money === "cash" && !(aside > 0 && this.fund() >= aside)) throw new Problem(Store.NO_FUND, 409);
      const id = Number(this.run("INSERT INTO matches (mode, fee, size, money, state, started) VALUES (?, ?, ?, ?, 'running', ?)", mode, fee, size, money, started).lastInsertRowid);
      if (money === "cash") this.addToFund(-aside, "set aside", id);
      for (const player of players) {
        this.move(player.id, FIRM, fee, "fee", id, { money });
        this.run("INSERT INTO seats (match_id, user_id, name) VALUES (?, ?, ?)", id, player.id, player.name);
      }
      for (const name of bots) this.run("INSERT INTO seats (match_id, name) VALUES (?, ?)", id, name);
      return id;
    });
  }

  // Saves the results and pays everyone at once. seats: [{ id, name, score,
  // met, result, payment, rating }], where id is null for a bot.
  closeMatch(match, seats) {
    this.together(() => {
      const { changes } = this.run("UPDATE matches SET state = 'done' WHERE id = ? AND state = 'running'", match);
      if (!changes) throw new Error(`Match ${match} was already closed`);
      const { money } = this.get("SELECT money FROM matches WHERE id = ?", match);
      for (const seat of seats) {
        this.run("UPDATE seats SET score = ?, met = ?, result = ? WHERE match_id = ? AND name = ?", seat.score, Number(seat.met), seat.result, match, seat.name);
        if (seat.id === null) continue;
        if (seat.payment) this.move(FIRM, seat.id, seat.payment, "reward", match, { money });
        const user = this.get("SELECT streak, best_streak FROM users WHERE id = ?", seat.id);
        const streak = { Won: user.streak + 1, Tied: user.streak, Lost: 0 }[seat.result];
        this.run("UPDATE users SET played = played + 1, passed = passed + ?, streak = ?, best_streak = ?, rating = ?, points = points + ? WHERE id = ?",
          Number(seat.result === "Won"), streak, Math.max(streak, user.best_streak), seat.rating, seat.points ?? 0, seat.id);
      }
      this.settleFund(match, seats.reduce((sum, seat) => sum + (seat.id === null ? 0 : seat.payment), 0));
    });
  }

  // Calls a match off and gives every fee back.
  refund(match) {
    this.together(() => {
      const { fee, money, state } = this.get("SELECT fee, money, state FROM matches WHERE id = ?", match);
      if (state !== "running") return;
      for (const { user_id } of this.all("SELECT user_id FROM seats WHERE match_id = ? AND user_id IS NOT NULL", match)) this.move(FIRM, user_id, fee, "refund", match, { money });
      this.settleFund(match, 0);
      this.run("UPDATE matches SET state = 'void' WHERE id = ?", match);
    });
  }
  // The same for every match that was cut off when the server stopped.
  refundCutOff() {
    const cut = this.all("SELECT id FROM matches WHERE state = 'running'");
    for (const { id } of cut) this.refund(id);
    return cut.length;
  }
}
