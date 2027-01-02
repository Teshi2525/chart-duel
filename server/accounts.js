// Accounts: names, passwords, staying logged in, and the record of demo credits.
import { Cash } from "./cash.js";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { FIRM } from "./store.js";
import { OPEN, Problem, RIVALS, SLOTS, TIERS } from "./rules.js";

const stretch = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const LEAST = 8; // characters in a password
const MOST = 200;
const NAME_CHANGES = 3;
const STAY = 30 * 24 * 3600 * 1000; // how long someone stays logged in
const START = 1000_00; // demo credits for a new account, while evaluations are open

const DEVELOPER = "Soup"; // the owner's permanent account in their private real-money copy

const quickHash = (text) => createHash("sha256").update(text).digest("hex"); // only for long random codes, never for passwords
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const code = (length) => [...randomBytes(length)].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");

async function hashPassword(password, salt = randomBytes(16).toString("hex")) {
  return `${salt}:${(await stretch(password.normalize("NFKC"), salt, 32, COST)).toString("hex")}`;
}
const checkPassword = async (password, saved) => same(await hashPassword(password, saved.split(":")[0]), saved);

const text = (value, what) => { if (typeof value !== "string") throw new Problem(`Enter ${what}.`); return value; };

// Spaces, dashes and capitals don't make a different name.
export const nameKey = (name) => name.normalize("NFKC").toLowerCase().replace(/[ _-]/g, "");
const TAKEN = new Set(["dualtrading", "dualtrader", "tickduel", "admin", "administrator", "moderator", "mod", "staff", "support", "help", "official", "system", "bot", "anonymous", "you", ...RIVALS.map((r) => nameKey(r.name))]);
// A first filter only. Names still need a way to be reported.
const RUDE = /fuck|shit|cunt|bitch|nazi|hitler|porn/;
function cleanName(typed) {
  const name = text(typed, "a username").normalize("NFKC").trim().replace(/\s+/g, " ");
  if (name.length < 3 || name.length > 16) throw new Problem("Use 3 to 16 characters.");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) throw new Problem("Use letters, numbers, spaces, - and _ only.");
  const plain = nameKey(name).replace(/[013457]/g, (n) => ({ 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t" })[n]);
  if (/^deleted\d+$/.test(nameKey(name)) || TAKEN.has(nameKey(name)) || TAKEN.has(plain) || RUDE.test(plain)) throw new Problem("That name isn't available.");
  return name;
}
function cleanPassword(typed) {
  const password = text(typed, "a password");
  if (password.length < LEAST) throw new Problem(`Use at least ${LEAST} characters for the password.`);
  if (password.length > MOST) throw new Problem(`Use at most ${MOST} characters for the password.`);
  return password;
}

export class Accounts {
  constructor(store, cash = new Cash(store), open = OPEN) { Object.assign(this, { store, cash, opened: open }); }

  async create(body) {
    const name = cleanName(body.name), password = await hashPassword(cleanPassword(body.password)), recovery = code(20);
    this.reserved(name);
    const id = this.unlessTaken(() => this.store.together(() => {
      const made = Number(this.store.run("INSERT INTO users (name, name_key, password, recovery, created) VALUES (?, ?, ?, ?, ?)", name, nameKey(name), password, quickHash(recovery), Date.now()).lastInsertRowid);
      if (this.opened && !this.cash.customers) this.store.move(FIRM, made, START, "demo");
      return made;
    }));
    return { token: this.open(id), recovery, account: this.show(id) };
  }
  unlessTaken(work) {
    try { return work(); } catch (error) {
      if (/UNIQUE.*name_key/.test(error.message)) throw new Problem("That name is taken.", 409);
      throw error;
    }
  }

  // The owner's own account, for the developer page (cash.js, "own"). Their code makes
  // it the first time, opens it after that, and is its password. It's kept in the
  // database, so updating the site doesn't touch it.
  async developer(typed) {
    const key = nameKey(DEVELOPER), find = () => this.store.get("SELECT id, password FROM users WHERE name_key = ?", key), password = typed.trim();
    if (!find()) {
      const hashed = await hashPassword(password);
      this.store.run("INSERT OR IGNORE INTO users (name, name_key, password, recovery, created) VALUES (?, ?, ?, '', ?)", DEVELOPER, key, hashed, Date.now());
    }
    const { id, password: saved } = find();
    if (!await checkPassword(password, saved)) this.store.run("UPDATE users SET password = ? WHERE id = ?", await hashPassword(password), id); // the code was changed
    this.store.run("UPDATE users SET cash_in = 1, cash_owner = 1 WHERE id = ?", id);
    return { token: this.open(id), account: this.show(id) };
  }
  reserved(name) { if (this.cash.mode === "own" && nameKey(name) === nameKey(DEVELOPER)) throw new Problem("That name isn't available."); }
  // So it can't be lost by accident.
  permanent(user) {
    if (this.cash.mode === "own" && this.store.get("SELECT name_key FROM users WHERE id = ?", user).name_key === nameKey(DEVELOPER)) throw new Problem("This account is permanent, so that can't be changed here.", 409);
  }

  async logIn(body) {
    const user = this.store.get("SELECT id, password FROM users WHERE name_key = ? AND id != 0 AND password != ''", nameKey(text(body.name, "your username")));
    const password = text(body.password, "your password").slice(0, MOST + 1);
    // Takes the same time whether or not the name exists.
    this.blank ??= hashPassword(code(20));
    const right = await checkPassword(password, user?.password ?? await this.blank);
    if (!user || !right) throw new Problem("That username or password isn't right.", 401);
    return { token: this.open(user.id), account: this.show(user.id) };
  }

  // Logs in with a new random token. Only its hash is kept.
  open(user) {
    const token = randomBytes(32).toString("base64url");
    this.store.run("DELETE FROM sessions WHERE expires < ?", Date.now());
    this.store.run("INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)", quickHash(token), user, Date.now() + STAY);
    return token;
  }
  who(token) {
    const session = token && this.store.get("SELECT user_id FROM sessions WHERE token = ? AND expires > ?", quickHash(token), Date.now());
    if (!session) throw new Problem("Log in first.", 401);
    return session.user_id;
  }
  logOut(token) { this.store.run("DELETE FROM sessions WHERE token = ?", quickHash(token)); }

  // Asks for the password again before anything that matters.
  async confirm(user, body) {
    const { password } = this.store.get("SELECT password FROM users WHERE id = ?", user);
    if (!await checkPassword(text(body.password, "your password").slice(0, MOST + 1), password)) throw new Problem("That password isn't right.", 403);
  }
  // Deletes everything that says who they were. What they traded and paid stays,
  // under a number, because the other traders' results and the record depend on it.
  remove(user) {
    this.store.together(() => {
      const name = `Deleted ${user}`;
      this.store.run("UPDATE users SET name = ?, name_key = ?, password = '', recovery = '', hidden = 1, badges = '[]', cash_in = 0, cash_owner = 0 WHERE id = ?", name, nameKey(name), user);
      this.store.run("UPDATE seats SET name = ? WHERE user_id = ?", name, user);
      this.store.run("DELETE FROM sessions WHERE user_id = ?", user);
    });
    return { ok: true };
  }
  // There's no email to send a reset to, so each account gets a code to keep.
  async recover(body) {
    const user = this.store.get("SELECT id, recovery FROM users WHERE name_key = ? AND id != 0 AND recovery != ''", nameKey(text(body.name, "your username")));
    const typed = quickHash(text(body.recovery, "your recovery code").trim().toLowerCase());
    if (!user || !same(typed, user.recovery)) throw new Problem("That username or recovery code isn't right.", 401);
    return this.setPassword(user.id, body.next, user.recovery);
  }
  // Logs out everywhere else, and replaces the recovery code.
  async setPassword(user, typed, used = null) {
    const password = await hashPassword(cleanPassword(typed)), recovery = code(20);
    this.store.together(() => {
      const { changes } = this.store.run("UPDATE users SET password = ?, recovery = ? WHERE id = ? AND (? IS NULL OR recovery = ?)", password, quickHash(recovery), user, used, used);
      if (!changes) throw new Problem("That recovery code has been used.", 401);
      this.store.run("DELETE FROM sessions WHERE user_id = ?", user);
    });
    return { token: this.open(user), recovery, account: this.show(user) };
  }

  rename(user, body) {
    const name = cleanName(body.name);
    this.permanent(user);
    this.reserved(name);
    this.unlessTaken(() => {
      const now = this.store.get("SELECT name, name_changes FROM users WHERE id = ?", user);
      if (name === now.name) throw new Problem("That's already your name.");
      if (now.name_changes >= NAME_CHANGES) throw new Problem("Your name is permanent now.", 409);
      this.store.run("UPDATE users SET name = ?, name_key = ?, name_changes = name_changes + 1 WHERE id = ?", name, nameKey(name), user);
    });
    return this.show(user);
  }
  hide(user, body) {
    if (typeof body.hidden !== "boolean") throw new Problem("Say whether to hide your name.");
    this.store.run("UPDATE users SET hidden = ? WHERE id = ?", Number(body.hidden), user);
    return this.show(user);
  }

  // Badges to wear. They have to be unlocked first.
  badges(user, body) {
    const { points } = this.store.get("SELECT points FROM users WHERE id = ?", user), { badges } = body;
    const has = (id) => TIERS.some((tier) => tier.badge === id && points >= tier.at);
    if (!Array.isArray(badges) || badges.length > SLOTS || new Set(badges).size !== badges.length || !badges.every((id) => typeof id === "string" && has(id))) throw new Problem("You can't wear those badges.");
    this.store.run("UPDATE users SET badges = ? WHERE id = ?", JSON.stringify(badges), user);
    return this.show(user);
  }

  show(user) {
    const row = this.store.get("SELECT id, name, name_changes, hidden, balance, rating, played, passed, streak, best_streak, points, badges FROM users WHERE id = ?", user);
    // The best result as a share of the account, which is 100 times the fee.
    const { best } = this.store.get("SELECT max(CAST(s.score AS REAL) / m.fee) AS best FROM seats s JOIN matches m ON m.id = s.match_id WHERE s.user_id = ? AND m.state = 'done'", user);
    return { id: row.id, bestPercent: best, name: row.name, changesLeft: NAME_CHANGES - row.name_changes, hidden: !!row.hidden, balance: row.balance / 100, rating: row.rating, played: row.played, passed: row.passed, streak: row.streak, bestStreak: row.best_streak, points: row.points, badges: JSON.parse(row.badges), cash: this.cash.brief(user) };
  }

  // ---------- Wallet ----------

  wallet(user) {
    const moves = this.store.all("SELECT * FROM transfers WHERE money = 'demo' AND (from_user = ?1 OR to_user = ?1) ORDER BY id DESC LIMIT 50", user);
    return { balance: this.store.balance(user) / 100, moves: moves.map((m) => ({ kind: m.kind, amount: (m.to_user === user ? 1 : -1) * m.amount / 100, match: m.match_id, made: m.made })) };
  }
  // Recent evaluations, each with whoever did best out of the others.
  history(user) {
    const mine = this.store.all("SELECT m.id, m.mode, m.fee, m.size, m.money, m.started, s.score, s.met, s.result FROM seats s JOIN matches m ON m.id = s.match_id WHERE s.user_id = ? AND m.state = 'done' ORDER BY m.id DESC LIMIT 20", user);
    return mine.map((m) => {
      const other = this.store.get("SELECT name, user_id, score FROM seats WHERE match_id = ? AND user_id IS NOT ? ORDER BY score DESC LIMIT 1", m.id, user);
      const paid = this.store.get("SELECT amount FROM transfers WHERE match_id = ? AND to_user = ?", m.id, user)?.amount ?? 0;
      return { id: m.id, mode: m.mode, fee: m.fee / 100, size: m.size, money: m.money, started: m.started, mine: m.score / 100, met: !!m.met, result: m.result, rival: other.name, bot: other.user_id === null, theirs: other.score / 100, change: (paid - m.fee) / 100 };
    });
  }
  // user: who is asking, if they're logged in.
  leaderboard(user = null) {
    return this.store.all("SELECT id, name, hidden, rating, passed FROM users WHERE id != 0 AND played > 0 AND password != '' ORDER BY rating DESC, id LIMIT 50")
      .map((row, i) => ({ place: i + 1, name: row.hidden ? "Anonymous" : row.name, rating: row.rating, passed: row.passed, ...(row.id === user ? { you: true } : {}) }));
  }
}
