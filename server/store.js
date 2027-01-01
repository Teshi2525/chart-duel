// The database: one SQLite file holding accounts, balances and results.
//
// Money is kept in whole cents. It only moves through move(), which writes a
// transfer and changes both balances in one step, so nothing can appear or
// vanish. User 0 is the firm: it gives out demo credits, takes fees and pays
// rewards, so it is the only one allowed below zero.
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Problem } from "./rules.js";

export const FIRM = 0;

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = FULL;
  PRAGMA foreign_keys = ON;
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
  CREATE TABLE IF NOT EXISTS transfers (
    id INTEGER PRIMARY KEY,
    from_user INTEGER NOT NULL REFERENCES users (id),
    to_user INTEGER NOT NULL REFERENCES users (id),
    amount INTEGER NOT NULL CHECK (amount > 0),
    kind TEXT NOT NULL CHECK (kind IN ('demo', 'fee', 'reward', 'refund')),
    match_id INTEGER REFERENCES matches (id),
    made INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS transfers_from ON transfers (from_user);
  CREATE INDEX IF NOT EXISTS transfers_to ON transfers (to_user);
  -- One fee and one payment for each person in a match, whatever goes wrong.
  CREATE UNIQUE INDEX IF NOT EXISTS one_fee ON transfers (match_id, from_user) WHERE kind = 'fee';
  CREATE UNIQUE INDEX IF NOT EXISTS one_payment ON transfers (match_id, to_user) WHERE kind IN ('reward', 'refund');
  -- The record of what moved can only be added to.
  CREATE TRIGGER IF NOT EXISTS keep_transfers BEFORE UPDATE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers are permanent'); END;
  CREATE TRIGGER IF NOT EXISTS keep_every_transfer BEFORE DELETE ON transfers BEGIN SELECT RAISE(ABORT, 'transfers are permanent'); END;
`;

export class Store {
  constructor(file) {
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file);
    this.db.exec(SCHEMA);
    if (file !== ":memory:") chmodSync(file, 0o600);
    this.ready = new Map();
    this.run("INSERT OR IGNORE INTO users (id, name, name_key, password, recovery, created) VALUES (0, 'DualTrading', 'dualtrading', '', '', ?)", Date.now());
  }
  // Values always go in separately from the SQL, never inside it.
  prepare(sql) {
    if (!this.ready.has(sql)) this.ready.set(sql, this.db.prepare(sql));
    return this.ready.get(sql);
  }
  get(sql, ...values) { return this.prepare(sql).get(...values); }
  all(sql, ...values) { return this.prepare(sql).all(...values); }
  run(sql, ...values) { return this.prepare(sql).run(...values); }
  close() { this.db.close(); }

  // All of it happens, or none of it. work must not wait for anything.
  together(work) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = work();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  balance(user) { return this.get("SELECT balance FROM users WHERE id = ?", user).balance; }

  // Call inside together().
  move(from, to, amount, kind, match = null) {
    if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error(`Bad amount: ${amount}`);
    if (from !== FIRM && this.balance(from) < amount) throw new Problem("You don't have enough demo credits.", 409);
    this.run("UPDATE users SET balance = balance - ? WHERE id = ?", amount, from);
    this.run("UPDATE users SET balance = balance + ? WHERE id = ?", amount, to);
    this.run("INSERT INTO transfers (from_user, to_user, amount, kind, match_id, made) VALUES (?, ?, ?, ?, ?, ?)", from, to, amount, kind, match, Date.now());
  }

  // Checks every balance against the transfers. Returns what doesn't add up.
  audit() {
    return this.all(`SELECT id, name, balance, (SELECT coalesce(sum(amount), 0) FROM transfers WHERE to_user = users.id)
      - (SELECT coalesce(sum(amount), 0) FROM transfers WHERE from_user = users.id) AS moved FROM users`).filter((row) => row.balance !== row.moved);
  }

  // ---------- Matches ----------

  // Takes every fee at the same moment. players: [{ id, name }], bots: [name].
  openMatch({ mode, fee, size, started, players, bots }) {
    return this.together(() => {
      const id = Number(this.run("INSERT INTO matches (mode, fee, size, state, started) VALUES (?, ?, ?, 'running', ?)", mode, fee, size, started).lastInsertRowid);
      for (const player of players) {
        this.move(player.id, FIRM, fee, "fee", id);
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
      for (const seat of seats) {
        this.run("UPDATE seats SET score = ?, met = ?, result = ? WHERE match_id = ? AND name = ?", seat.score, Number(seat.met), seat.result, match, seat.name);
        if (seat.id === null) continue;
        if (seat.payment) this.move(FIRM, seat.id, seat.payment, "reward", match);
        const user = this.get("SELECT streak, best_streak FROM users WHERE id = ?", seat.id);
        const streak = { Won: user.streak + 1, Tied: user.streak, Lost: 0 }[seat.result];
        this.run("UPDATE users SET played = played + 1, passed = passed + ?, streak = ?, best_streak = ?, rating = ?, points = points + ? WHERE id = ?",
          Number(seat.result === "Won"), streak, Math.max(streak, user.best_streak), seat.rating, seat.points ?? 0, seat.id);
      }
    });
  }

  // Calls a match off and gives every fee back.
  refund(match) {
    this.together(() => {
      const { fee, state } = this.get("SELECT fee, state FROM matches WHERE id = ?", match);
      if (state !== "running") return;
      for (const { user_id } of this.all("SELECT user_id FROM seats WHERE match_id = ? AND user_id IS NOT NULL", match)) this.move(FIRM, user_id, fee, "refund", match);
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
