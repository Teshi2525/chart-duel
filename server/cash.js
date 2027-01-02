// The private money section: paying in, taking out, and the owner's books.
//
// It works with TEST MONEY only. The amounts are pretend, no payment company is
// connected, and nothing here can send or receive crypto. It refuses to start in
// any other mode. README.md lists what has to be done before that can change.
//
// It's kept apart from demo credits: its own balance, its own code to get in, and
// only evaluations between people.
//
// The firm pays every reward from a fund the owner fills. Fees are the firm's income
// and never go into it. An evaluation can't start until the most it could pay has
// been set aside, so a reward never waits for, or depends on, anyone's fee.
import { createHash, timingSafeEqual } from "node:crypto";
import { FIRM } from "./store.js";
import * as moonpay from "./moonpay.js";
import { Problem } from "./rules.js";

const DAY = 24 * 3600 * 1000;
export const CASH = {
  COINS: ["BTC", "SOL", "ETH", "USDC"],
  LEAST: 500, // the smallest payment in or out, in cents
  DAILY: 100_00, // the most someone can add in a day
  MOST_FUND: 10_000_00, // the most the owner can put into the reward fund at once
  MOST_FEE: 100, // the largest evaluation, in dollars
  RULES: "2027-01-02", // change it to ask everyone to agree again
};
const digest = (text) => createHash("sha256").update(text).digest();

export class Cash {
  constructor(store, { mode = "off", code = "", ownerCode = "" } = {}) {
    if (!["off", "test"].includes(mode)) throw new Error(`There is no "${mode}" money. It can be off or test. See "Real money" in server/README.md.`);
    for (const secret of [code, ownerCode]) if (secret && secret.length < 8) throw new Error("Use at least 8 characters for CASH_CODE and OWNER_CODE.");
    if (code && code === ownerCode) throw new Error("CASH_CODE and OWNER_CODE have to be different.");
    Object.assign(this, { store, mode, code, ownerCode, secret: moonpay.makeSecret() });
  }
  person(user) { return this.store.get("SELECT cash, cash_in, cash_owner, cash_agreed FROM users WHERE id = ?", user); }

  // What a page needs to know before showing anything about it.
  brief(user) {
    const { cash, cash_in: inside, cash_agreed: agreed } = this.person(user);
    return { mode: this.mode, inside: !!inside, agreed: agreed === CASH.RULES, balance: cash / 100 };
  }
  // Only someone who has the code, and agreed to the rules, while it's switched on.
  use(user) {
    if (this.mode === "off") throw new Problem("This section is switched off.", 403);
    const { inside, agreed } = this.brief(user);
    if (!inside) throw new Problem("This section is private.", 403);
    if (!agreed) throw new Problem("Read and accept the rules first.", 403);
  }

  // ---------- Getting in ----------

  // Whose code it is: "owner" or "visitor". Anything else is refused.
  check(code) {
    if (typeof code !== "string") throw new Problem("Enter the code.");
    const is = (secret) => !!secret && timingSafeEqual(digest(code.trim()), digest(secret));
    if (is(this.ownerCode)) return "owner";
    if (is(this.code)) return "visitor";
    throw new Problem("That code isn't right.", 403);
  }
  unlock(user, { code }) {
    if (this.mode === "off") throw new Problem("This section is switched off.", 403);
    const owner = this.check(code) === "owner";
    this.store.run("UPDATE users SET cash_in = 1, cash_owner = max(cash_owner, ?) WHERE id = ?", Number(owner), user);
    return this.show(user);
  }
  agree(user, { adult, rules }) {
    if (adult !== true || rules !== true) throw new Problem("Tick both boxes to go on.");
    if (!this.brief(user).inside) throw new Problem("This section is private.", 403);
    this.store.run("UPDATE users SET cash_agreed = ? WHERE id = ?", CASH.RULES, user);
    return this.show(user);
  }

  show(user) {
    const brief = this.brief(user);
    if (!brief.inside) return { mode: brief.mode, inside: false };
    const held = this.store.get("SELECT coalesce(sum(m.fee), 0) AS held FROM seats s JOIN matches m ON m.id = s.match_id WHERE s.user_id = ? AND m.money = 'cash' AND m.state = 'running'", user).held;
    const payments = this.store.all("SELECT id, way, amount, coin, made FROM payments WHERE user_id = ? AND state = 'waiting' ORDER BY id DESC", user);
    const log = this.store.all("SELECT * FROM transfers WHERE money = 'cash' AND (from_user = ?1 OR to_user = ?1) ORDER BY id DESC LIMIT 50", user);
    return {
      ...brief, owner: !!this.person(user).cash_owner, held: held / 100, coins: CASH.COINS, least: CASH.LEAST / 100, daily: CASH.DAILY / 100, left: Math.max(0, CASH.DAILY - this.added(user)) / 100, mostFee: CASH.MOST_FEE,
      payments: payments.map((p) => ({ ...p, amount: p.amount / 100 })),
      log: log.map((m) => ({ kind: m.kind, amount: (m.to_user === user ? 1 : -1) * m.amount / 100, made: m.made })),
    };
  }

  // ---------- Paying in ----------

  cents(amount) {
    const cents = Math.round(amount * 100);
    if (typeof amount !== "number" || !Number.isSafeInteger(cents) || Math.abs(cents - amount * 100) > 1e-6) throw new Problem("Enter an amount in dollars and cents.");
    if (cents < CASH.LEAST) throw new Problem(`The smallest amount is $${CASH.LEAST / 100}.`);
    return cents;
  }
  coin(coin) { if (!CASH.COINS.includes(coin)) throw new Problem("Choose one of the coins."); return coin; }
  // What someone has added, or started adding, in the last day.
  added(user) { return this.store.get("SELECT coalesce(sum(amount), 0) AS n FROM payments WHERE user_id = ? AND way = 'in' AND state IN ('waiting', 'done') AND made > ?", user, Date.now() - DAY).n; }

  // Starts a payment. Nothing is added until it's paid.
  deposit(user, { amount, coin }) {
    this.use(user);
    const cents = this.cents(amount), left = CASH.DAILY - this.added(user);
    if (cents > left) throw new Problem(left > 0 ? `You can add $${left / 100} more today.` : "You've reached today's limit for adding money.", 409);
    this.store.run("INSERT INTO payments (user_id, way, amount, coin, state, made) VALUES (?, 'in', ?, ?, 'waiting', ?)", user, cents, this.coin(coin), Date.now());
    return this.show(user);
  }
  waiting(id, way) {
    const payment = Number.isSafeInteger(id) && this.store.get("SELECT * FROM payments WHERE id = ? AND way = ? AND state = 'waiting'", id, way);
    if (!payment) throw new Problem("That payment isn't waiting any more.", 409);
    return payment;
  }
  mine(user, id) {
    const payment = this.waiting(id, "in");
    if (payment.user_id !== user) throw new Problem("That payment isn't waiting any more.", 409);
    return payment;
  }
  finish(payment, state) { this.store.run("UPDATE payments SET state = ?, ended = ? WHERE id = ?", state, Date.now(), payment.id); }
  // Stands in for a payment company saying the money has arrived.
  pretend(user, { id }) {
    this.use(user);
    if (this.mode !== "test") throw new Problem("Only test money can be pretended.", 403);
    this.store.together(() => {
      const payment = this.mine(user, id);
      this.finish(payment, "done");
      this.store.move(FIRM, user, payment.amount, "deposit", null, { money: "cash", payment: payment.id });
    });
    return this.show(user);
  }
  cancel(user, { id }) {
    this.finish(this.mine(user, id), "cancelled");
    return this.show(user);
  }

  // ---------- A rehearsal of MoonPay ----------

  // What happens when a message from MoonPay comes in. It can come twice, late or
  // from someone pretending to be them. Returns what was done about it.
  hear(text, signature) {
    if (this.mode !== "test") throw new Problem("Only test money can be pretended.", 403);
    const told = moonpay.read(text, signature, this.secret);
    if (!told) return { did: "refused" };
    if (told.kind !== "arrived") return { did: told.kind };
    return this.store.together(() => {
      if (this.store.get("SELECT 1 AS found FROM arrivals WHERE tx = ?", told.tx)) return { did: "repeat" };
      if (!this.person(told.user)?.cash_in) return { did: "unknown" };
      const now = Date.now(), coin = CASH.COINS.includes(told.coin) ? told.coin : "USDC";
      const id = Number(this.store.run("INSERT INTO payments (user_id, way, amount, coin, state, made, ended) VALUES (?, 'in', ?, ?, 'done', ?, ?)", told.user, told.cents, coin, now, now).lastInsertRowid);
      this.store.run("INSERT INTO arrivals (tx, payment_id) VALUES (?, ?)", told.tx, id);
      this.store.move(FIRM, told.user, told.cents, "deposit", null, { money: "cash", payment: id });
      return { did: "added", amount: told.cents / 100 };
    });
  }
  // Plays one of the things that can happen, and says what the server did.
  rehearse(user, { amount, coin, happens }) {
    this.use(user);
    const cents = this.cents(amount), left = CASH.DAILY - this.added(user);
    this.coin(coin);
    if (cents > left) throw new Problem(left > 0 ? `You can add $${left / 100} more today.` : "You've reached today's limit for adding money.", 409);
    const events = { arrives: "DEPOSIT_TX_CONFIRMED", twice: "DEPOSIT_TX_CONFIRMED", fake: "DEPOSIT_TX_CONFIRMED", small: "DEPOSIT_BELOW_MINIMUM", review: "DEPOSIT_UNDER_REVIEW" };
    if (typeof happens !== "string" || !Object.hasOwn(events, happens)) throw new Problem("Choose what should happen.");
    const { text, signature } = moonpay.pretend(events[happens], { user, cents, coin }, happens === "fake" ? "a stranger's guess" : this.secret);
    const heard = [this.hear(text, signature)];
    if (happens === "twice") heard.push(this.hear(text, signature));
    return { ...this.show(user), heard };
  }

  // ---------- Taking out ----------

  // The money leaves their balance at once, and the owner decides. The account's
  // password has been checked already.
  withdraw(user, { amount, coin }) {
    this.use(user);
    const cents = this.cents(amount);
    this.coin(coin);
    this.store.together(() => {
      const id = Number(this.store.run("INSERT INTO payments (user_id, way, amount, coin, state, made) VALUES (?, 'out', ?, ?, 'waiting', ?)", user, cents, coin, Date.now()).lastInsertRowid);
      this.store.move(user, FIRM, cents, "withdraw", null, { money: "cash", payment: id });
    });
    return this.show(user);
  }
  // Deleting an account would strand what's in here.
  canClose(user) {
    const waiting = this.store.get("SELECT count(*) AS n FROM payments WHERE user_id = ? AND way = 'out' AND state = 'waiting'", user).n;
    if (waiting) throw new Problem("You have a withdrawal waiting. Delete your account once it's been handled.", 409);
    if (this.mode !== "test" && this.person(user).cash) throw new Problem("Take your money out first.", 409);
  }

  // ---------- For the owner ----------

  owner(user) { if (!this.person(user).cash_owner) throw new Problem("Only the owner can see this.", 403); }
  decide(user, { id, sent }) {
    this.owner(user);
    if (typeof sent !== "boolean") throw new Problem("Say whether it was sent.");
    this.store.together(() => {
      const payment = this.waiting(id, "out");
      this.finish(payment, sent ? "done" : "refused");
      if (!sent) this.store.move(FIRM, payment.user_id, payment.amount, "returned", null, { money: "cash", payment: payment.id });
    });
    return this.books(user);
  }
  // The owner puts more into the reward fund.
  fill(user, { amount }) {
    this.owner(user);
    if (this.mode !== "test") throw new Problem("Only test money can be pretended.", 403);
    const cents = this.cents(amount);
    if (cents > CASH.MOST_FUND) throw new Problem(`Add up to $${CASH.MOST_FUND / 100} at a time.`);
    this.store.addToFund(cents);
    return this.books(user);
  }
  // Where every cent is. off should always be 0.
  books(user) {
    this.owner(user);
    const sum = (sql, ...values) => this.store.get(`SELECT coalesce(sum(${sql}`, ...values).n;
    const paid = (way, state) => sum("amount), 0) AS n FROM payments WHERE way = ? AND state = ?", way, state);
    const moved = (kind, state) => sum("t.amount), 0) AS n FROM transfers t JOIN matches m ON m.id = t.match_id WHERE t.money = 'cash' AND t.kind = ? AND m.state = ?", kind, state);
    const added = paid("in", "done"), out = paid("out", "done"), leaving = paid("out", "waiting");
    const balances = sum("cash), 0) AS n FROM users WHERE id != 0"), held = moved("fee", "running");
    const fees = moved("fee", "done"), rewards = moved("reward", "done");
    const filled = sum("amount), 0) AS n FROM fund WHERE kind = ?", "added"), fund = this.store.fund();
    const aside = sum("-f.amount), 0) AS n FROM fund f JOIN matches m ON m.id = f.match_id WHERE f.kind = 'set aside' AND m.state = ?", "running");
    const wrong = this.store.audit().length, inDollars = (o) => Object.fromEntries(Object.entries(o).map(([key, n]) => [key, n / 100]));
    return {
      ...inDollars({ added, out, leaving, balances, held, fees, rewards, filled, fund, aside, off: added + filled - out - leaving - balances - held - fees - fund - aside }), wrong,
      evaluations: this.store.get("SELECT count(*) AS n FROM matches WHERE money = 'cash' AND state = 'done'").n,
      requests: this.store.all("SELECT p.id, p.amount, p.coin, p.made, u.name FROM payments p JOIN users u ON u.id = p.user_id WHERE p.way = 'out' AND p.state = 'waiting' ORDER BY p.id").map((p) => ({ ...p, amount: p.amount / 100 })),
      people: this.store.all("SELECT name, cash FROM users WHERE cash_in = 1 AND id != 0 ORDER BY cash DESC, id LIMIT 100").map((p) => ({ name: p.name, balance: p.cash / 100 })),
    };
  }
}
