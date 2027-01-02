// The private money section: paying in, taking out, and the owner's books.
//
// It has five modes. "test" uses free coins on Sepolia, a practice network, through
// Request Network (request.js), for people with a code. "review" uses the same coins,
// but works the way it will for customers, for the private review copy. "live" is for customers and
// real money. "own" is
// the same with the owners' own real money: a private copy that only their code
// opens, so that payments can be tried for real before there are any customers.
//
// Customers pay into the owner's own wallet. Nothing is added to a balance until
// Request Network, asked directly, says the payment is complete. Withdrawals go back
// to the wallet someone paid from, and the owner signs each one.
//
// It's kept apart from demo credits: its own balance, and only evaluations between
// people.
//
// The firm pays every reward from a fund the owner fills. Fees are the firm's income
// and never go into it. An evaluation can't start until the most it could pay has
// been set aside, so a reward never waits for, or depends on, anyone's fee.
import { createHash, timingSafeEqual } from "node:crypto";
import { FIRM } from "./store.js";
import { RequestNetwork } from "./request.js";
import { FEES, Problem, evaluationFor } from "./rules.js";

const DAY = 24 * 3600 * 1000;
const PAGE_LASTS = 8 * DAY; // how long to watch a payment page. Theirs close after 7 days
const AGAIN = 4000; // the soonest to ask about the same payment twice
export const CASH = {
  LEAST: 500, // the smallest payment in or out, in cents
  DAILY: 100_00, // the most someone can add in a day
  MOST_FUND: 10_000_00, // the most the owner can put into the reward fund at once
  MOST_FEE: 100, // the largest evaluation, in dollars
  RULES: { off: "", test: "2027-01-02-request", review: "2027-01-02-live", own: "2027-01-02-live", live: "2027-01-02-live" }, // change it to ask everyone to agree again
};
// Who customers are paying. The wallet page and the terms point to this, so it has to
// be true. It's public. Until all four are filled in, the wallet page says they're missing.
export const SELLER = { name: "", address: "", email: "", phone: "" };
const digest = (text) => createHash("sha256").update(text).digest();

export class Cash {
  constructor(store, { mode = "off", code = "", ownerCode = "", request, door = false, seller = SELLER } = {}) {
    if (!["off", "test", "review", "own", "live"].includes(mode)) throw new Error(`There is no "${mode}" money.`);
    if (mode === "own" && (code || !door)) throw new Error("The owners' own money only works in a private copy, with REVIEW on and no CASH_CODE.");
    for (const secret of [code, ownerCode]) if (secret && secret.length < 8) throw new Error("Use at least 8 characters for CASH_CODE and OWNER_CODE.");
    if (code && code === ownerCode) throw new Error("CASH_CODE and OWNER_CODE have to be different.");
    Object.assign(this, { store, mode, code, ownerCode, seller: Object.values(seller).every((part) => part.trim()) ? seller : null, request: new RequestNetwork(mode === "off" ? {} : { ...request, real: mode === "live", own: mode === "own" }), asked: new Map(), opening: new Set() });
    if (mode === "live" && !this.request.ready) throw new Error("Real money needs RN_CLIENT_ID and RN_DESTINATION.");
    if (mode !== "off") store.cashIs(this.live || mode === "own" ? "live" : "test");
  }
  get live() { return this.mode === "live"; }
  // Whether it works the way it will for customers: no code, and no free credits.
  get customers() { return ["live", "review", "own"].includes(this.mode); }
  // Whether someone there may pay or take a paid evaluation. Taking money out is
  // never stopped by this. Country blocks are applied at the door (access.js).
  serves() { return true; }
  person(user) { return this.store.get("SELECT cash, cash_in, cash_owner, cash_agreed FROM users WHERE id = ?", user); }

  // What a page needs to know before showing anything about it.
  brief(user) {
    const { cash, cash_in: inside, cash_agreed: agreed } = this.person(user);
    return { mode: this.mode, inside: this.customers || !!inside, agreed: agreed === CASH.RULES[this.mode], balance: cash / 100 };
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
    this.store.run("UPDATE users SET cash_agreed = ? WHERE id = ?", CASH.RULES[this.mode], user);
    return this.show(user);
  }

  show(user) {
    const brief = this.brief(user);
    if (!brief.inside) return { mode: brief.mode, inside: false };
    const held = this.store.get("SELECT coalesce(sum(m.fee), 0) AS held FROM seats s JOIN matches m ON m.id = s.match_id WHERE s.user_id = ? AND m.money = 'cash' AND m.state = 'running'", user).held;
    const payments = this.store.all("SELECT p.id, p.way, p.amount, p.coin, p.made, g.url, g.wallet FROM payments p LEFT JOIN pages g ON g.payment_id = p.id WHERE p.user_id = ? AND p.state = 'waiting' ORDER BY p.id DESC", user);
    const log = this.store.all("SELECT * FROM transfers WHERE money = 'cash' AND (from_user = ?1 OR to_user = ?1) ORDER BY id DESC LIMIT 50", user);
    return {
      ...brief, owner: !!this.person(user).cash_owner, held: held / 100, ready: this.request.ready, coin: this.request.coin, network: this.request.network?.label, seller: this.seller, upTo: this.upTo(), wallet: this.wallet(user), least: CASH.LEAST / 100, daily: CASH.DAILY / 100, left: Math.max(0, CASH.DAILY - this.added(user)) / 100, mostFee: CASH.MOST_FEE,
      // A withdrawal's page is only for the owner.
      payments: payments.map((p) => ({ ...p, amount: p.amount / 100, url: p.way === "in" ? p.url : null })),
      log: log.map((m) => ({ kind: m.kind, amount: (m.to_user === user ? 1 : -1) * m.amount / 100, made: m.made })),
    };
  }

  // The largest one on one fee whose reward the fund can set aside now, or 0. People
  // see it before they pay, so nobody adds money they can't use without knowing.
  upTo() {
    const fund = this.store.fund();
    return Math.max(0, ...FEES.filter((fee) => fee <= CASH.MOST_FEE && Math.round(evaluationFor(fee, 2).shared * 100) <= fund));
  }

  // ---------- Paying in ----------

  cents(amount) {
    const cents = Math.round(amount * 100);
    if (typeof amount !== "number" || !Number.isSafeInteger(cents) || Math.abs(cents - amount * 100) > 1e-6) throw new Problem("Enter an amount in dollars and cents.");
    if (cents < CASH.LEAST) throw new Problem(`The smallest amount is $${CASH.LEAST / 100}.`);
    return cents;
  }
  // What someone has added, or started adding, in the last day.
  added(user) { return this.store.get("SELECT coalesce(sum(amount), 0) AS n FROM payments WHERE user_id = ? AND way = 'in' AND state IN ('waiting', 'done') AND made > ?", user, Date.now() - DAY).n; }

  // Makes a payment page. Nothing is added until it's paid.
  // back: where their page's "back" button goes.
  async deposit(user, { amount }, back = null) {
    this.use(user);
    if (!this.request.ready) throw new Problem("Adding money isn't set up yet.", 503);
    const cents = this.cents(amount), left = CASH.DAILY - this.added(user);
    if (cents > left) throw new Problem(left > 0 ? `You can add $${left / 100} more today.` : "You've reached today's limit for adding money.", 409);
    // Counted towards the limit before asking, so that asking twice at once can't pass it.
    const id = Number(this.store.run("INSERT INTO payments (user_id, way, amount, coin, state, made) VALUES (?, 'in', ?, ?, 'waiting', ?)", user, cents, this.request.coin, Date.now()).lastInsertRowid);
    try {
      const { request, url } = await this.request.page(cents, `deposit-${id}`, back);
      this.store.run("INSERT INTO pages (payment_id, request_id, url) VALUES (?, ?, ?)", id, request, url);
    } catch (error) { this.finish({ id }, "cancelled"); throw error; }
    return this.show(user);
  }
  waiting(id, way) {
    const payment = Number.isSafeInteger(id) && this.store.get("SELECT * FROM payments WHERE id = ? AND way = ? AND state = 'waiting'", id, way);
    if (!payment) throw new Problem("That payment isn't waiting any more.", 409);
    return payment;
  }
  finish(payment, state) { this.store.run("UPDATE payments SET state = ?, ended = ? WHERE id = ?", state, Date.now(), payment.id); }
  // Takes it off their list. If it gets paid after all, it still counts.
  cancel(user, { id }) {
    const payment = this.waiting(id, "in");
    if (payment.user_id !== user) throw new Problem("That payment isn't waiting any more.", 409);
    this.finish(payment, "cancelled");
    return this.show(user);
  }

  // ---------- Finding out what was paid ----------

  // Payments whose page could still be paid.
  unpaid(more = "", ...values) {
    return this.store.all(`SELECT p.*, g.request_id FROM payments p JOIN pages g ON g.payment_id = p.id WHERE g.request_id IS NOT NULL AND g.tx IS NULL
      AND (p.state = 'waiting' OR (p.way = 'in' AND p.state = 'cancelled')) AND p.made > ? ${more} ORDER BY p.id`, Date.now() - PAGE_LASTS, ...values);
  }
  // Asks Request Network about one, and acts on the answer. This is the only way
  // that money is added. What we wrote down decides how much, and not what they say.
  async settle(payment) {
    this.asked.set(payment.id, Date.now());
    const paid = await this.request.paid(payment.request_id);
    if (!paid) return false;
    return this.store.together(() => {
      // Something else may have got here first while we waited for the answer.
      const { state, way, user_id: user, amount } = this.store.get("SELECT * FROM payments WHERE id = ?", payment.id);
      if (!(state === "waiting" || (way === "in" && state === "cancelled"))) return false;
      this.finish(payment, "done");
      this.store.run("UPDATE pages SET tx = ?, wallet = coalesce(wallet, ?) WHERE payment_id = ?", paid.tx ?? "paid", paid.wallet, payment.id);
      if (way === "in") this.store.move(FIRM, user, amount, "deposit", null, { money: "cash", payment: payment.id });
      this.asked.delete(payment.id);
      return true;
    });
  }
  // Checks the ones that haven't been asked about for a while, a few at a time.
  async look(list, apart, most) {
    if (this.mode === "off" || !this.request.ready) return;
    const due = list.filter((p) => !(Date.now() - this.asked.get(p.id) < apart)).sort((a, b) => (this.asked.get(a.id) ?? 0) - (this.asked.get(b.id) ?? 0)).slice(0, most);
    await Promise.all(due.map((p) => this.settle(p).catch(() => false))); // told in the log, and tried again later
  }
  lookFor(user) { return this.look(this.unpaid("AND p.user_id = ?", user), AGAIN, 3); }
  // Called often. Looks at everyone's now and then, because messages can go missing.
  step() {
    if (this.mode === "off" || !this.request.ready || Date.now() - (this.looked ?? 0) < 20000) return;
    this.looked = Date.now();
    this.look(this.unpaid(), 60000, 3).catch((error) => console.error(error));
  }
  // A message from Request Network. It only tells us which payment to ask about, so
  // a faked, repeated or wrong one can't add anything.
  async hear(text, signature) {
    if (this.mode === "off") throw new Problem("This section is switched off.", 403);
    if (!this.request.genuine(text, signature)) throw new Problem("That isn't signed by Request Network.", 401);
    let told = null;
    try { told = JSON.parse(text); } catch { /* ignored below */ }
    if (told?.event !== "payment.confirmed" || typeof told.requestId !== "string") return { ok: true };
    const [payment] = this.unpaid("AND g.request_id = ?", told.requestId);
    if (payment) await this.settle(payment); // if this fails they're told, and send it again
    return { ok: true };
  }

  // ---------- Taking out ----------

  // Where someone's withdrawals go: the wallet they last paid from. Nobody types an
  // address, so none can be mistyped, and a stolen account can't send it elsewhere.
  wallet(user) { return this.store.get("SELECT g.wallet FROM payments p JOIN pages g ON g.payment_id = p.id WHERE p.user_id = ? AND p.way = 'in' AND p.state = 'done' AND g.wallet IS NOT NULL ORDER BY p.ended DESC, p.id DESC LIMIT 1", user)?.wallet ?? null; }

  // The money leaves their balance at once, and the owner decides. The account's
  // password has been checked already.
  withdraw(user, { amount }) {
    this.use(user);
    const cents = this.cents(amount), wallet = this.wallet(user);
    if (!wallet) throw new Problem("Withdrawals go back to the wallet you paid from, and you haven't paid from one yet.", 409);
    this.store.together(() => {
      const id = Number(this.store.run("INSERT INTO payments (user_id, way, amount, coin, state, made) VALUES (?, 'out', ?, ?, 'waiting', ?)", user, cents, this.request.coin ?? "USDC", Date.now()).lastInsertRowid);
      this.store.run("INSERT INTO pages (payment_id, wallet) VALUES (?, ?)", id, wallet);
      this.store.move(user, FIRM, cents, "withdraw", null, { money: "cash", payment: id });
    });
    return this.show(user);
  }
  // Deleting an account would strand what's in here.
  canClose(user) {
    const waiting = this.store.get("SELECT count(*) AS n FROM payments WHERE user_id = ? AND way = 'out' AND state = 'waiting'", user).n;
    if (waiting) throw new Problem("You have a withdrawal waiting. Delete your account once it's been handled.", 409);
    if (this.mode === "off") return;
    if (this.person(user).cash) throw new Problem("Take your money out first.", 409);
    if (this.unpaid("AND p.user_id = ? AND p.state = 'waiting'", user).length) throw new Problem("You have a payment waiting. Finish or cancel it first.", 409);
  }

  // ---------- For the owner ----------

  owner(user) { if (!this.person(user).cash_owner) throw new Problem("Only the owner can see this.", 403); }
  // Makes the page where the owner signs a withdrawal. It's only made once, so the
  // same one can't be paid twice. It's marked as sent when Request Network says so.
  async payOut(user, { id }) {
    this.owner(user);
    const payment = this.waiting(id, "out"), { url, wallet } = this.store.get("SELECT url, wallet FROM pages WHERE payment_id = ?", id) ?? {};
    if (url) return this.books(user);
    if (!wallet) throw new Problem("There's no wallet to send this one to. Refuse it, so the money goes back to their balance.", 409);
    if (this.opening.has(id)) throw new Problem("That one is being opened already.", 409);
    this.opening.add(id);
    try {
      const made = await this.request.payout(payment.amount, wallet, `withdrawal-${id}`);
      this.store.run("UPDATE pages SET request_id = ?, url = ? WHERE payment_id = ?", made.request, made.url, id);
    } finally { this.opening.delete(id); }
    return this.books(user);
  }
  // Puts the money back in their balance. Once there's a page for it, that could
  // have been paid a moment ago, so Request Network is asked first.
  async refuse(user, { id }) {
    this.owner(user);
    this.waiting(id, "out");
    if (this.opening.has(id)) throw new Problem("That one is being opened already.", 409);
    const [page] = this.unpaid("AND p.id = ?", id);
    if (page && await this.settle(page)) throw new Problem("That one has just been paid, so it can't be refused.", 409);
    this.store.together(() => {
      const payment = this.waiting(id, "out");
      this.finish(payment, "refused");
      this.store.move(FIRM, payment.user_id, payment.amount, "returned", null, { money: "cash", payment: payment.id });
    });
    return this.books(user);
  }
  // The owner puts more into the reward fund.
  fill(user, { amount }) {
    this.owner(user);
    if (this.mode === "off") throw new Problem("This section is switched off.", 403);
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
      setUp: { ready: this.request.ready, messages: !!this.request.secret, wallet: this.request.wallet ?? null, coin: this.request.coin ?? null },
      ...inDollars({ added, out, leaving, balances, held, fees, rewards, filled, fund, aside, off: added + filled - out - leaving - balances - held - fees - fund - aside }), wrong,
      evaluations: this.store.get("SELECT count(*) AS n FROM matches WHERE money = 'cash' AND state = 'done'").n,
      requests: this.store.all("SELECT p.id, p.amount, p.coin, p.made, u.name, g.url, g.wallet FROM payments p JOIN users u ON u.id = p.user_id LEFT JOIN pages g ON g.payment_id = p.id WHERE p.way = 'out' AND p.state = 'waiting' ORDER BY p.id").map((p) => ({ ...p, amount: p.amount / 100 })),
      people: this.store.all("SELECT name, cash FROM users WHERE cash_in = 1 AND id != 0 ORDER BY cash DESC, id LIMIT 100").map((p) => ({ name: p.name, balance: p.cash / 100 })),
    };
  }
}
