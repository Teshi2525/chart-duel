// Run with: node --test server/test.js
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { Accounts } from "./accounts.js";
import { Arena } from "./arena.js";
import { start } from "./main.js";
import { Match } from "./match.js";
import { FEES, GROUPS, Market, RIVALS, Trader, evaluationFor, secureRandom } from "./rules.js";
import { FIRM, Store } from "./store.js";

const site = (file) => readFileSync(new URL(`../js/${file}`, import.meta.url), "utf8");

// An arena with its own clock, and people with $1,000 each.
function setUp(people = 2) {
  const store = new Store(":memory:"), clock = { now: 1_000_000 };
  const arena = new Arena(store, { now: () => clock.now });
  const users = [], heard = {};
  for (let i = 0; i < people; i++) {
    const id = Number(store.run("INSERT INTO users (name, name_key, password, recovery, created) VALUES (?, ?, '', '', 0)", `Trader${i}`, `trader${i}`).lastInsertRowid);
    store.together(() => store.move(FIRM, id, 1000_00, "demo"));
    users.push(id);
    heard[id] = [];
    arena.connect(id, (message) => heard[id].push(structuredClone(message)));
  }
  const pass = (ms, each = 100) => { for (const end = clock.now + ms; clock.now < end;) { clock.now = Math.min(end, clock.now + each); arena.step(); } };
  // Ends a match with these results: { user: [profit, trades] }. Bots get nothing unless given.
  const finish = (match, results, bots = []) => {
    for (const [id, p] of match.players) { const [profit, trades] = results[id] ?? [0, 0]; p.setPace("candle", clock.now); p.trader.flatten(p.price); Object.assign(p.trader, { banked: profit, trades }); }
    match.bots.forEach((b, i) => { const [profit, trades] = bots[i] ?? [0, 0]; b.trader.run = () => {}; Object.assign(b.trader, { position: 0, banked: profit, trades, broke: false }); });
    pass(match.ends - clock.now + 100, 1000);
  };
  const money = (user) => store.balance(user) / 100;
  return { store, arena, clock, users, heard, pass, finish, money, last: (id, t) => heard[id].findLast((m) => m.t === t) };
}
const refuses = (work, words) => assert.throws(work, (error) => { assert.match(error.message, words); return true; });

describe("same rules as the website", () => {
  test("the practice bots match js/site.js", () => {
    assert.deepEqual(RIVALS, new Function(`${site("site.js").match(/const RIVALS = \[[\s\S]*?\n\];/)[0]} return RIVALS;`)());
  });
  test("stops, targets and trailing stops behave like js/brackets.js", () => {
    const Brackets = new Function(`${site("brackets.js")}\nreturn Brackets;`)();
    let hits = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const any = secureRandom(), terms = evaluationFor(500); // no loss limit, which the page checks separately
      const match = new Match({ id: 1, mode: "practice", fee: 500, size: 2, users: [{ id: 1, name: "A", rating: 1000 }], bots: [], now: 0, lead: 0 });
      const mine = match.players.get(1), trader = new Trader(terms), market = { price: mine.price };
      const theirs = Object.assign(Object.create(Brackets.prototype), { trader, market, side: 0, stop: null, target: null, trail: null, drag: null, flatten: (price) => trader.flatten(price), closed: () => hits++, placed() {} });
      for (let i = 0; i < 400; i++) {
        mine.advance(1);
        market.price = mine.price;
        theirs.check();
        if (any() < 0.05) { const side = [1, -1, 0][Math.floor(any() * 3)], n = 1 + Math.floor(any() * 10); mine.order(side, n); if (side) trader.trade(side * n, market.price); else trader.flatten(market.price); theirs.changed(); }
        if (theirs.side && any() < 0.1) { const kind = any() < 0.5 ? "stop" : "target", level = market.price + Math.round((any() - 0.5) * 80) / 4; mine.setLevels({ [kind]: level }); theirs.set(kind, level); }
        if (theirs.side && theirs.stop !== null && any() < 0.05) { const on = theirs.trail === null; mine.setLevels({ trail: on }); theirs.toggleTrail(); }
        if (theirs.side && any() < 0.02) { mine.setLevels({ stop: null }); theirs.clear("stop"); }
        assert.deepEqual([mine.stop, mine.target, mine.trail, mine.trader.position, mine.trader.banked, mine.trader.trades], [theirs.stop, theirs.target, theirs.trail, trader.position, trader.banked, trader.trades]);
      }
    }
    assert.ok(hits > 50, `only ${hits} stops and targets were reached`);
  });
  test("every size pays what the site promises", () => {
    for (const fee of FEES) for (const size of GROUPS) {
      const { arena, store, users: [a], finish, money } = setUp(1), terms = evaluationFor(fee, size);
      arena.practice(a, { fee, size });
      assert.equal(money(a), 1000 - fee);
      finish([...arena.matches][0], { [a]: [terms.target, 3] });
      assert.equal(money(a), 1000 - fee + terms.reward);
      assert.deepEqual(store.audit(), []);
    }
  });
});

describe("the hidden chart", () => {
  test("a page is never sent a price before its trader reaches it", () => {
    const { arena, users: [a, b], heard, pass } = setUp(2);
    arena.wait(a, { fee: 20 });
    arena.wait(b, { fee: 20 });
    const [match] = arena.matches;
    pass(3000);
    arena.act(b, (p) => p.setPace("candle", arena.now()));
    for (let i = 0; i < 20; i++) arena.act(b, (p) => p.nextCandle("5m"));
    pass(10_000);
    const slow = match.players.get(a), fast = match.players.get(b);
    assert.equal(slow.ticks, 25); // 10 seconds at 400 ms
    assert.ok(fast.ticks > 5000);
    const sent = (id) => heard[id].filter((m) => m.t === "bars").flatMap((m) => m.bars);
    assert.deepEqual(sent(a), match.chart.bars.slice(0, 25));
    assert.deepEqual(sent(b), match.chart.bars.slice(0, fast.ticks));
    assert.equal(match.show(a).bars.length, 25); // and after reconnecting
  });
  test("the history unpacks to the same chart, with nothing after the start", () => {
    let n = 1;
    const random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; };
    const match = new Match({ id: 1, mode: "practice", fee: 20, size: 2, users: [{ id: 1, name: "A", rating: 1000 }], bots: [], now: 0 });
    const Chart = match.chart.constructor, chart = new Chart(random);
    for (let i = 1; i < 500; i++) chart.at(i);
    n = 1;
    const market = new Market(random), unpacked = JSON.parse(gunzipSync(chart.history));
    for (const [i, list] of [market.hours, market.minutes, market.seconds].entries()) {
      let { time, open, size, bars } = unpacked[i];
      assert.equal(bars.length, list.length);
      for (const [j, [high, low, close, volume]] of bars.entries()) {
        const bar = { time, open, high: open + high / 4, low: open + low / 4, close: open + close / 4, volume };
        if (j % 50 === 0 || j > bars.length - 50) assert.deepEqual({ ...bar }, { ...list[j] });
        open = bar.close;
        time += size;
      }
    }
  });
  test("orders use the server's price, whatever the page says", () => {
    const { arena, users: [a], pass } = setUp(1);
    arena.practice(a, { fee: 20 });
    refuses(() => arena.act(a, (p) => p.order(1, 1)), /hasn't started/);
    pass(5000);
    const [match] = arena.matches, state = arena.act(a, (p) => p.order(1, 3));
    assert.equal(state.average, match.chart.at(state.tick));
    for (const [side, n] of [[2, 1], [1, 0], [1, 11], [1, 1.5], [1, "1"], ["1", 1], [1, -5], [1, NaN], [null, 1]]) refuses(() => arena.act(a, (p) => p.order(side, n)), /isn't an order/);
    for (const level of ["5", NaN, Infinity, -1, {}]) refuses(() => arena.act(a, (p) => p.setLevels({ stop: level })), /isn't a price/);
    for (let i = 0; i < 5; i++) arena.act(a, (p) => p.order(1, 10));
    assert.equal(match.players.get(a).trader.position, 10);
  });
});

describe("results", () => {
  // [profits and trades], expected results, expected change to each wallet
  const cases = [
    ["one passes", [[100, 3], [99.99, 3]], [18, -20], ["Won", "Lost"]],
    ["both meet the rules, higher passes", [[100, 3], [150, 5]], [-20, 18], ["Lost", "Won"]],
    ["nobody passes", [[50, 3], [0, 0]], [-20, -20], ["Lost", "Lost"]],
    ["too few trades", [[500, 2], [100, 3]], [-20, 18], ["Lost", "Won"]],
    ["an exact tie returns both fees", [[120, 3], [120, 3]], [0, 0], ["Tied", "Tied"]],
  ];
  for (const [name, results, changes, expected] of cases) test(name, () => {
    const { arena, store, users, finish, money, last } = setUp(2);
    for (const id of users) arena.wait(id, { fee: 20 });
    assert.deepEqual(users.map(money), [980, 980]);
    finish([...arena.matches][0], { [users[0]]: results[0], [users[1]]: results[1] });
    assert.deepEqual(users.map((id) => money(id) - 1000), changes);
    assert.deepEqual(users.map((id) => last(id, "result").result), expected);
    assert.deepEqual(store.audit(), []);
    assert.equal(arena.places.size + arena.matches.size, 0);
  });
  test("three tie in a group of six and share the payout", () => {
    const { arena, store, users, finish, money } = setUp(6);
    for (const id of users) arena.wait(id, { fee: 20, size: 6 });
    finish([...arena.matches][0], Object.fromEntries(users.map((id, i) => [id, [i < 3 ? 200 : 110, 3]])));
    assert.deepEqual(users.map(money), [1020, 1020, 1020, 980, 980, 980]); // $120 between three
    assert.deepEqual(store.audit(), []);
  });
  test("passing the loss limit stops trading but not the timer", () => {
    const { arena, users: [a], pass, last } = setUp(1);
    arena.practice(a, { fee: 20 });
    pass(4000);
    const [match] = arena.matches, player = match.players.get(a);
    arena.act(a, (p) => p.order(1, 1));
    player.trader.banked = -200;
    pass(1000);
    assert.equal(player.trader.broke, true);
    assert.equal(player.trader.position, 0);
    refuses(() => arena.act(a, (p) => p.order(1, 1)), /loss limit/);
    player.trader.banked = 5000; // even a huge profit can't pass now
    player.trader.trades = 9;
    assert.equal(arena.matches.size, 1);
    pass(match.ends - arena.now() + 100, 1000);
    assert.equal(last(a, "result").result, "Lost");
  });
  test("over $100 has no loss limit and needs one trade", () => {
    const { arena, users: [a], finish, money, pass } = setUp(1);
    arena.practice(a, { fee: 200 });
    pass(4000);
    const [match] = arena.matches, player = match.players.get(a);
    player.trader.banked = -50_000;
    pass(2000);
    assert.equal(player.trader.broke, false);
    finish(match, { [a]: [1000, 1] });
    assert.equal(money(a), 1180);
  });
  test("leaving early doesn't pass, and doesn't hand it to the other trader", () => {
    const { arena, store, users: [a, b], finish, money, pass, last } = setUp(2);
    for (const id of [a, b]) arena.wait(id, { fee: 20 });
    const [match] = arena.matches;
    pass(5000);
    match.players.get(a).trader.banked = 900;
    match.players.get(a).trader.trades = 5;
    arena.leave(a);
    assert.equal(arena.where(a).kind, "none");
    finish(match, { [a]: [900, 5], [b]: [20, 3] });
    assert.deepEqual([money(a), money(b)], [980, 980]);
    assert.equal(last(b, "result").result, "Lost");
    assert.deepEqual(store.audit(), []);
  });
  test("friends don't change each other's rating, strangers do", () => {
    const { arena, store, users: [a, b], finish } = setUp(2);
    const rating = (id) => store.get("SELECT rating FROM users WHERE id = ?", id).rating;
    const { room } = arena.openRoom(a, { fee: 20 });
    arena.joinRoom(b, { code: room.code, fee: 20 });
    arena.startRoom(a);
    finish([...arena.matches][0], { [a]: [100, 3] });
    assert.deepEqual([rating(a), rating(b)], [1000, 1000]);
    for (const id of [a, b]) arena.wait(id, { fee: 20 });
    finish([...arena.matches][0], { [a]: [100, 3] });
    assert.deepEqual([rating(a), rating(b)], [1016, 984]);
  });
});

describe("bringing people together", () => {
  test("only the same fee and group size meet", () => {
    const { arena, users: [a, b, c, d], money } = setUp(4);
    arena.wait(a, { fee: 20 });
    arena.wait(b, { fee: 25 });
    arena.wait(c, { fee: 20, size: 4 });
    assert.equal(arena.matches.size, 0);
    assert.deepEqual([a, b, c].map(money), [1000, 1000, 1000]); // nothing is charged for waiting
    arena.wait(d, { fee: 20 });
    assert.deepEqual([...[...arena.matches][0].players.keys()].sort(), [a, d].sort());
  });
  test("larger sizes are agreed by both before anyone pays", () => {
    const { arena, users: [a, b], money, last } = setUp(2);
    arena.wait(a, { most: 500, least: 200 });
    arena.wait(b, { most: 230 });
    assert.equal(last(a, "place").fee, 230);
    arena.agree(a, { fee: 230 });
    assert.deepEqual([money(a), money(b), arena.matches.size], [1000, 1000, 0]);
    refuses(() => arena.agree(b, { fee: 200 }), /gone/);
    arena.agree(b, { fee: 230 });
    assert.deepEqual([money(a), money(b), arena.matches.size], [770, 770, 1]);
  });
  test("an offer nobody answers ends, and whoever agreed keeps waiting", () => {
    const { arena, users: [a, b], money, pass } = setUp(2);
    arena.wait(a, { most: 300 });
    arena.wait(b, { most: 300 });
    arena.agree(a, { fee: 300 });
    pass(21_000);
    assert.deepEqual([arena.where(a).kind, arena.where(b).kind, money(a)], ["wait", "none", 1000]);
  });
  test("nobody can be in two places or spend credits they don't have", () => {
    const { arena, store, users: [a, b] } = setUp(2);
    refuses(() => arena.wait(a, { most: 1001 }), /enough demo credits/);
    refuses(() => arena.practice(a, { fee: 5000 }), /enough demo credits/);
    arena.wait(a, { fee: 100 });
    for (const work of [() => arena.wait(a, { fee: 5 }), () => arena.practice(a, { fee: 5 }), () => arena.openRoom(a, { fee: 5 })]) refuses(work, /already/);
    for (const wrong of [{ fee: 7 }, { fee: -5 }, { fee: "20" }, { fee: 20, size: 3 }, { fee: 0 }, {}, { fee: 20.5 }, { most: 200, least: 300 }, { most: 200, least: 50 }, { most: 200, size: 4 }, { fee: 20, least: 5 }]) assert.throws(() => arena.wait(b, wrong), undefined, JSON.stringify(wrong));
    assert.equal(arena.where(b).kind, "none");
    assert.deepEqual(store.audit(), []);
  });
  test("a friend's invite fills with bots, and refuses the wrong fee or too many people", () => {
    const { arena, users: [a, b, c, d, e], money } = setUp(5);
    const { room } = arena.openRoom(a, { fee: 50, size: 4 });
    refuses(() => arena.startRoom(a), /Wait for a friend/);
    refuses(() => arena.joinRoom(b, { code: room.code, fee: 5 }), /fee has changed/);
    refuses(() => arena.joinRoom(b, { code: "nope", fee: 50 }), /has ended/);
    arena.joinRoom(b, { code: room.code, fee: 50 });
    refuses(() => arena.startRoom(b), /Only the person/);
    arena.startRoom(a);
    const [match] = arena.matches;
    assert.deepEqual([match.players.size, match.bots.length, money(a), money(b)], [2, 2, 950, 950]);
    const second = arena.openRoom(c, { fee: 5 }).room;
    arena.joinRoom(d, { code: second.code, fee: 5 });
    refuses(() => arena.joinRoom(e, { code: second.code, fee: 5 }), /full/);
    arena.leave(c);
    assert.equal(arena.where(d).kind, "none");
  });
  test("closing the page loses a place in the queue, but not a match", () => {
    const store = new Store(":memory:"), clock = { now: 0 }, arena = new Arena(store, { now: () => clock.now });
    const id = Number(store.run("INSERT INTO users (name, name_key, password, recovery, created) VALUES ('A', 'a', '', '', 0)").lastInsertRowid);
    store.together(() => store.move(FIRM, id, 1000_00, "demo"));
    let close = arena.connect(id, () => {});
    arena.wait(id, { fee: 5 });
    close();
    clock.now += 5000; arena.step();
    assert.equal(arena.where(id).kind, "wait");
    clock.now += 6000; arena.step();
    assert.equal(arena.where(id).kind, "none");
    close = arena.connect(id, () => {});
    arena.practice(id, { fee: 5 });
    close();
    clock.now += 60_000; arena.step();
    assert.equal(arena.where(id).kind, "match");
  });
});

describe("money", () => {
  test("transfers can't be changed, repeated or overdrawn", () => {
    const { store, arena, users: [a] } = setUp(1);
    assert.throws(() => store.run("UPDATE transfers SET amount = 1"), /permanent/);
    assert.throws(() => store.run("DELETE FROM transfers"), /permanent/);
    assert.throws(() => store.run("UPDATE users SET balance = -1 WHERE id = ?", a), /CHECK/);
    for (const amount of [0, -5, 1.5, NaN, Infinity]) assert.throws(() => store.together(() => store.move(a, FIRM, amount, "fee")));
    arena.practice(a, { fee: 20 });
    const [match] = arena.matches, seats = match.results().map((s) => (s.id ? { ...s, result: "Won", payment: 3800 } : s));
    store.closeMatch(match.id, seats);
    assert.throws(() => store.closeMatch(match.id, seats), /already closed/);
    assert.throws(() => store.together(() => store.move(FIRM, a, 3800, "reward", match.id)), /UNIQUE/);
    store.refund(match.id);
    assert.equal(store.balance(a), 1018_00);
    assert.deepEqual(store.audit(), []);
  });
  test("a broken match gives the fees back", (t) => {
    t.mock.method(console, "error", () => {});
    const { arena, store, users: [a, b], money, pass } = setUp(2);
    for (const id of [a, b]) arena.wait(id, { fee: 20 });
    [...arena.matches][0].step = () => { throw new Error("broken"); };
    pass(100);
    assert.deepEqual([money(a), money(b), arena.where(a).kind], [1000, 1000, "none"]);
    assert.deepEqual(store.audit(), []);
  });
});

// ---------- Over the internet ----------

const folder = mkdtempSync(join(tmpdir(), "dualtrading-"));
after(() => rmSync(folder, { recursive: true, force: true }));
async function online(options = {}) {
  const running = await start({ port: 0, file: ":memory:", origins: ["https://good.example"], ...options });
  const ask = async (method, path, { token, body, headers = {}, raw } = {}) => {
    const response = await fetch(`http://127.0.0.1:${running.port}${path}`, { method, headers: { ...(method === "POST" ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: method === "POST" ? raw ?? JSON.stringify(body ?? {}) : undefined });
    return { status: response.status, headers: response.headers, body: await response.json().catch(() => null) };
  };
  const listen = async (token) => {
    const stopper = new AbortController(), heard = [];
    const response = await fetch(`http://127.0.0.1:${running.port}/api/stream`, { headers: { Authorization: `Bearer ${token}` }, signal: stopper.signal });
    (async () => { let text = ""; const reader = response.body.pipeThrough(new TextDecoderStream()); try { for await (const part of reader) { const lines = (text + part).split("\n"); text = lines.pop(); heard.push(...lines.map((l) => JSON.parse(l))); } } catch { /* closed */ } })();
    const until = async (t) => { for (let i = 0; i < 200; i++) { const found = heard.find((m) => m.t === t); if (found) return found; await new Promise((r) => setTimeout(r, 50)); } throw new Error(`never heard ${t}`); };
    return { heard, until, close: () => stopper.abort() };
  };
  return { ...running, ask, listen };
}

describe("accounts", () => {
  test("signing up, logging in and out, and names", async (t) => {
    const s = await online();
    t.after(s.stop);
    const made = await s.ask("POST", "/api/account", { body: { name: " Te  shi ", password: "correct horse" } });
    assert.equal(made.status, 200);
    assert.deepEqual([made.body.account.name, made.body.account.balance], ["Te shi", 1000]);
    for (const name of ["teshi", "TE-SHI", "Ｔｅｓｈｉ", "admin", "Adm1n", "Dual Trading", "Kage", "ab", "x".repeat(17), "<script>", "a\u202Eb c", "", null, 5, {}]) {
      await assert.rejects(new Accounts(s.store).create({ name, password: "correct horse" }), undefined, String(name));
    }
    for (const password of ["short", "", null, 12345678, "x".repeat(201)]) await assert.rejects(new Accounts(s.store).create({ name: "Kanin", password }));
    assert.equal((await s.ask("GET", "/api/account", { token: made.body.token })).status, 200);
    const again = await s.ask("POST", "/api/login", { body: { name: "TE shi", password: "correct horse" } });
    assert.equal(again.status, 200);
    await s.ask("POST", "/api/logout", { token: made.body.token });
    assert.equal((await s.ask("GET", "/api/account", { token: made.body.token })).status, 401);
    const token = again.body.token;
    for (const name of ["One", "Two", "Three"]) assert.equal((await s.ask("POST", "/api/name", { token, body: { name } })).status, 200);
    assert.equal((await s.ask("POST", "/api/name", { token, body: { name: "Four" } })).status, 409);
  });
  test("passwords and tokens are never kept or sent back", async (t) => {
    const s = await online();
    t.after(s.stop);
    const { body } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    const saved = JSON.stringify([s.store.all("SELECT * FROM users"), s.store.all("SELECT * FROM sessions")]);
    for (const secret of ["correct horse", body.token, body.recovery]) assert.ok(!saved.includes(secret));
    assert.ok(!/password|recovery|hash/.test(JSON.stringify([body.account, (await s.ask("GET", "/api/leaderboard")).body])));
  });
  test("a forgotten password needs the recovery code, which works once", async (t) => {
    const s = await online();
    t.after(s.stop);
    const { body } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.equal((await s.ask("POST", "/api/recover", { body: { name: "Teshi", recovery: "wrong", next: "new password" } })).status, 401);
    const fixed = await s.ask("POST", "/api/recover", { body: { name: "Teshi", recovery: body.recovery, next: "new password" } });
    assert.equal(fixed.status, 200);
    assert.equal((await s.ask("GET", "/api/account", { token: body.token })).status, 401); // logged out everywhere
    assert.equal((await s.ask("POST", "/api/recover", { body: { name: "Teshi", recovery: body.recovery, next: "another one" } })).status, 401);
    assert.equal((await s.ask("POST", "/api/login", { body: { name: "Teshi", password: "correct horse" } })).status, 401);
    assert.equal((await s.ask("POST", "/api/login", { body: { name: "Teshi", password: "new password" } })).status, 200);
  });
  test("guessing passwords is cut off, even all at once", async (t) => {
    const s = await online();
    t.after(s.stop);
    await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    const tries = await Promise.all(["Teshi", "te shi", "TESHI", "te-shi"].flatMap((name) => Array.from({ length: 5 }, (_, i) => s.ask("POST", "/api/login", { body: { name, password: `guess number ${i}` } }))));
    assert.equal(tries.filter((r) => r.status === 401).length, 10);
    assert.equal(tries.filter((r) => r.status === 429).length, 10);
  });
});

describe("the web server", () => {
  test("refuses strangers, other websites and broken requests", async (t) => {
    const s = await online();
    t.after(s.stop);
    const { body: { token } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    for (const path of ["/api/account", "/api/wallet", "/api/history", "/api/stream", "/api/match/chart", "/api/rooms"]) assert.equal((await s.ask("GET", path)).status, 401, path);
    for (const path of ["/api/practice", "/api/wallet/demo", "/api/match/order", "/api/rooms/start"]) assert.equal((await s.ask("POST", path, { token: "x".repeat(43) })).status, 401, path);
    for (const path of ["/", "/data/dualtrading.db", "/../main.js", "/api/constructor", "/api/wallet/withdraw"]) assert.equal((await s.ask("GET", path, { token })).status, 404, path);
    assert.equal((await s.ask("GET", "/api/health", { headers: { Origin: "https://evil.example" } })).headers.get("access-control-allow-origin"), null);
    assert.equal((await s.ask("GET", "/api/health", { headers: { Origin: "https://good.example" } })).headers.get("access-control-allow-origin"), "https://good.example");
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: "{" })).status, 400);
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: "[]" })).status, 400);
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: `{"a":"${"x".repeat(9000)}"}` })).status, 413);
    assert.equal((await s.ask("POST", "/api/practice", { token, headers: { "Content-Type": "text/plain" } })).status, 415);
    for (const amount of [1, -50, "50", 1e9, null]) assert.equal((await s.ask("POST", "/api/wallet/demo", { token, body: { amount } })).status, 400);
    assert.equal((await s.ask("POST", "/api/wallet/demo", { token, body: { amount: 50 } })).body.balance, 1050);
    assert.deepEqual(s.store.audit(), []);
  });
  test("two people play a whole evaluation", async (t) => {
    const s = await online({ timing: { seconds: 3, lead: 300 } });
    t.after(s.stop);
    const people = await Promise.all(["Teshi", "Kanin"].map(async (name) => (await s.ask("POST", "/api/account", { body: { name, password: "correct horse" } })).body));
    const pages = await Promise.all(people.map((p) => s.listen(p.token)));
    await Promise.all(people.map((p) => s.ask("POST", "/api/wait", { token: p.token, body: { fee: 20 } })));
    await Promise.all(pages.map((p) => p.until("bars")));
    const charts = await Promise.all(people.map((p) => s.ask("GET", "/api/match/chart", { token: p.token })));
    assert.deepEqual(charts[0].body, charts[1].body);
    // Five orders at the same moment are all counted, once each.
    const orders = await Promise.all(Array.from({ length: 5 }, () => s.ask("POST", "/api/match/order", { token: people[0].token, body: { side: 1, quantity: 1 } })));
    assert.deepEqual(orders.map((o) => o.body.position).sort(), [1, 2, 3, 4, 5]);
    const results = await Promise.all(pages.map((p) => p.until("result")));
    const bars = pages.map((p) => p.heard.filter((m) => m.t === "bars").flatMap((m) => m.bars));
    assert.equal(bars[0].length, 7); // 3 seconds at 400 ms
    assert.deepEqual(bars[0], bars[1]);
    assert.deepEqual(results.map((r) => r.traders.length), [2, 2]);
    assert.equal((await s.ask("GET", "/api/history", { token: people[0].token })).body.length, 1);
    assert.deepEqual(s.store.audit(), []);
    pages.forEach((p) => p.close());
  });
  test("stopping the server mid-match gives the fees back when it restarts", async (t) => {
    t.mock.method(console, "log", () => {});
    const file = join(folder, "a", "test.db");
    let s = await online({ file });
    const { body: { token } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    await s.ask("POST", "/api/practice", { token, body: { fee: 100 } });
    assert.equal((await s.ask("GET", "/api/account", { token })).body.balance, 900);
    await s.stop();
    assert.ok(existsSync(file));
    s = await online({ file });
    t.after(() => s.stop());
    assert.equal((await s.ask("GET", "/api/account", { token })).body.balance, 1000);
    assert.deepEqual(s.store.audit(), []);
  });
});
