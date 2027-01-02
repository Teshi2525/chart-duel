// Run with: node --test server/test.js
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { Access, BLOCKED, PRIVATE, cookieFrom, shut } from "./access.js";
import { Accounts } from "./accounts.js";
import { Arena } from "./arena.js";
import { CASH, Cash } from "./cash.js";
import { openFile } from "./file.js";
import { start } from "./main.js";
import { DELAY, Match } from "./match.js";
import { RequestNetwork, genuine, sign } from "./request.js";
import { Bot, FEES, GROUPS, LiveMarket, RIVALS, Trader, evaluationFor, timingFor } from "./rules.js";
import { FIRM, Store } from "./store.js";

const site = (file) => readFileSync(new URL(`../js/${file}`, import.meta.url), "utf8");

// Made-up "live" prices, so the tests don't need the internet. They move a
// little each time step() is called, unless held.
const MONDAY = Date.parse("2027-01-04T15:00:00Z"); // 10 in the morning in New York
function fakeMarkets(now = MONDAY) {
  const markets = {};
  for (const id of ["nas", "btc"]) {
    const market = new LiveMarket(id), bar = { open: 20000, high: 20000, low: 20000, close: 20000, volume: 1 }, time = Math.floor(now / 1000);
    market.load([{ ...bar, time: Math.floor(time / 60) * 60 - 3600 }], [{ ...bar, time: Math.floor(time / 3600) * 3600 - 86400 }], 20000, now);
    market.ok = () => !market.stopped;
    market.step = (at) => { if (!market.stopped) market.take(market.held ? market.price : market.price + Math.round((Math.random() - 0.5) * 8) / 2, at); };
    markets[id] = market;
  }
  return markets;
}
// An arena with its own clock, and people with $1,000 each.
function setUp(people = 2, now = MONDAY) {
  const store = new Store(openFile(":memory:")), clock = { now }, markets = fakeMarkets(now);
  const arena = new Arena(store, { now: () => clock.now, markets });
  const users = [], heard = {};
  for (let i = 0; i < people; i++) {
    const id = Number(store.run("INSERT INTO users (name, name_key, password, recovery, created) VALUES (?, ?, 'none', 'none', 0)", `Trader${i}`, `trader${i}`).lastInsertRowid);
    store.together(() => store.move(FIRM, id, 1000_00, "demo"));
    users.push(id);
    heard[id] = [];
    arena.connect(id, (message) => heard[id].push(structuredClone(message)));
  }
  const pass = (ms, each = 100) => { for (const end = clock.now + ms; clock.now < end;) { clock.now = Math.min(end, clock.now + each); for (const m of Object.values(markets)) m.step(clock.now); arena.step(); } };
  // Ends a match with these results: { user: [profit, trades] }. Bots get nothing unless given.
  const finish = (match, results, bots = []) => {
    for (const [id, p] of match.players) { const [profit, trades] = results[id] ?? [0, 0]; p.trader.flatten(p.price); Object.assign(p.trader, { banked: profit, trades }); }
    match.bots.forEach((b, i) => { const [profit, trades] = bots[i] ?? [0, 0]; b.trader.run = () => {}; Object.assign(b.trader, { position: 0, banked: profit, trades, broke: false }); });
    match.ends = Math.min(match.ends, Math.max(match.starts, clock.now) + 2000);
    pass(match.ends - clock.now + 100, 1000);
  };
  const money = (user) => store.balance(user) / 100;
  return { store, arena, clock, markets, market: markets.nas, users, heard, pass, finish, money, last: (id, t) => heard[id].findLast((m) => m.t === t) };
}
const rejects = (work, words) => assert.rejects(async () => work(), (error) => { assert.match(error.message, words); return true; });
const refuses = (work, words) => assert.throws(work, (error) => { assert.match(error.message, words); return true; });

describe("same rules as the website", () => {
  test("the practice bots match js/site.js", () => {
    assert.deepEqual(RIVALS, new Function(`${site("site.js").match(/const RIVALS = \[[\s\S]*?\n\];/)[0]} return RIVALS;`)());
  });
  test("stops, targets and trailing stops behave like js/brackets.js", () => {
    const Brackets = new Function(`${site("brackets.js")}\nreturn Brackets;`)();
    let hits = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const any = Math.random, terms = evaluationFor(500), live = fakeMarkets().nas; // no loss limit, which the page checks separately
      const match = new Match({ id: 1, mode: "practice", fee: 500, size: 2, users: [{ id: 1, name: "A", rating: 1000 }], bots: [], now: MONDAY, lead: 0, market: live });
      const mine = match.players.get(1), trader = new Trader(terms), market = { price: mine.price };
      const theirs = Object.assign(Object.create(Brackets.prototype), { trader, market, side: 0, stop: null, target: null, trail: null, drag: null, flatten: (price) => trader.flatten(price), closed: () => hits++, placed() {}, moved() {} });
      for (let i = 0; i < 400; i++) {
        match.hear({ time: MONDAY / 1000 + i, close: match.price + Math.round((any() - 0.5) * 24) / 2 });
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

describe("live prices", () => {
  test("times follow the day in New York, in winter and summer", () => {
    const at = (when, fee) => { const t = timingFor(fee, Date.parse(when)); return [t.open, new Date(t.ends).toISOString().slice(0, 16)]; };
    assert.deepEqual(at("2027-01-04T15:00Z", 5), [true, "2027-01-04T15:02"]);
    assert.deepEqual(at("2027-01-04T15:00Z", 100), [true, "2027-01-04T15:20"]);
    assert.deepEqual(at("2027-01-03T15:00Z", 25), [true, "2027-01-03T15:05"]);
    assert.deepEqual(at("2027-01-03T15:00Z", 50), [true, "2027-01-03T16:00"]);
    assert.deepEqual(at("2027-01-05T03:00Z", 25), [true, "2027-01-05T03:02"]); // Monday night there
    assert.deepEqual(at("2027-01-04T04:30Z", 25), [true, "2027-01-04T04:35"]); // still Sunday there
    assert.deepEqual(at("2027-01-04T14:29Z", 101), [false, "2027-01-04T20:50"]);
    assert.deepEqual(at("2027-01-04T14:30Z", 101), [true, "2027-01-04T20:50"]);
    assert.deepEqual(at("2027-01-04T19:51Z", 101), [false, "2027-01-04T20:50"]);
    assert.deepEqual(at("2027-01-03T15:00Z", 101), [true, "2027-01-03T21:00"]);
    assert.deepEqual(at("2027-07-06T13:30Z", 101), [true, "2027-07-06T19:50"]);
  });
  test("everyone gets the same prices at the same moment", () => {
    const { arena, users: [a, b], heard, pass } = setUp(2);
    for (const id of [a, b]) arena.wait(id, { fee: 20, market: "btc" });
    const [match] = arena.matches;
    pass(20_000);
    const prices = (id) => heard[id].filter((m) => m.t === "price");
    assert.ok(prices(a).length > 20);
    assert.deepEqual(prices(a), prices(b));
    assert.equal(match.players.get(a).price, match.market.price);
    assert.equal(match.market.id, "btc");
  });
  test("a price from after the end never counts", () => {
    const { arena, users: [a], pass, market, last } = setUp(1);
    arena.practice(a, { fee: 20 });
    pass(4000);
    const [match] = arena.matches;
    market.held = true;
    arena.act(a, (p) => p.order(1, 1));
    const { price } = match;
    match.hear({ time: match.ends / 1000, close: price + 500 });
    assert.equal(match.price, price);
    match.hear({ time: match.ends / 1000 - 1, close: price + 3 });
    assert.equal(match.price, price + 3);
    pass(match.ends - arena.now() + 100, 1000);
    assert.ok(last(a, "result"));
  });
  test("orders wait half a second, then fill at the price of that moment", async () => {
    const { arena, users: [a, b], pass, market, clock } = setUp(2);
    for (const user of [a, b]) arena.wait(user, { fee: 20 });
    pass(4000);
    market.held = true;
    const [match] = arena.matches, me = match.players.get(a), { price } = match, move = (to) => market.take(to, clock.now);
    // Someone who saw the jump first gains nothing by it.
    const early = arena.ask(a, (p) => p.order(1, 1)), other = arena.ask(b, (p) => p.order(-1, 1));
    pass(DELAY - 100);
    assert.equal(me.trader.position, 0);
    move(price + 20);
    pass(100);
    assert.deepEqual([(await early).average, (await other).average], [price + 20, price + 20], "the same wait for everyone");
    // A price that comes after the moment doesn't count, even if it's heard first.
    const close = arena.ask(a, (p) => p.order(0));
    clock.now += DELAY + 20;
    move(price + 90);
    assert.equal((await close).banked, 0);
    // Taking a target away is an order too. Here the price gets there first.
    await Promise.all([arena.ask(a, (p) => p.order(1, 1)), arena.ask(a, (p) => p.setLevels({ target: price + 95 })), pass(DELAY)]);
    const late = arena.ask(a, (p) => p.setLevels({ target: null }));
    move(price + 120);
    pass(DELAY);
    await rejects(() => late, /Open a trade first/);
    assert.equal(me.trader.banked, 5 * match.terms.point);
    // In the order they came, and a wrong one doesn't stop the next.
    const [bad, good] = [arena.ask(a, (p) => p.order(5, 1)), arena.ask(a, (p) => p.order(1, 2))];
    const told = Promise.allSettled([bad, good]);
    pass(DELAY);
    assert.deepEqual((await told).map((r) => r.status), ["rejected", "fulfilled"]);
    const many = Promise.allSettled(Array.from({ length: 25 }, () => arena.ask(a, (p) => p.order(0))));
    pass(DELAY);
    assert.equal((await many).filter((r) => r.status === "rejected").length, 5);
  });
  test("an order too close to the end is turned down, and so is one when it's called off", async (t) => {
    t.mock.method(console, "error", () => {});
    const { arena, users: [a, b], pass, clock } = setUp(2);
    arena.practice(a, { fee: 20 });
    arena.practice(b, { fee: 20 });
    pass(4000);
    const [one, two] = arena.matches;
    const cut = Promise.allSettled([arena.ask(b, (p) => p.order(1, 1))]);
    arena.fail(two, new Error("test"));
    assert.match((await cut)[0].reason.message, /ended before/);
    pass(one.ends - clock.now - 300);
    const late = Promise.allSettled([arena.ask(a, (p) => p.order(1, 1))]);
    pass(1000);
    assert.match((await late)[0].reason.message, /ended before|ran out/);
    assert.equal(one.players.get(a).trader.trades, 0);
  });
  test("nobody can trade on an old price, and if prices never return the fees come back", (t) => {
    t.mock.method(console, "error", () => {});
    const { arena, store, users: [a], money, pass, market } = setUp(1);
    arena.practice(a, { fee: 20 });
    pass(4000);
    market.stopped = true;
    refuses(() => arena.act(a, (p) => p.order(1, 1)), /live prices/);
    pass(200_000, 1000);
    assert.equal(arena.matches.size, 1); // still waiting for the last prices
    pass(60_000, 1000);
    assert.deepEqual([money(a), arena.where(a).kind, arena.matches.size], [1000, "none", 0]);
    refuses(() => arena.practice(a, { fee: 20 }), /live prices/);
    assert.deepEqual(store.audit(), []);
  });
  test("missed minutes are played back, and a stop inside one fills at its level", () => {
    const { arena, users: [a], pass, market } = setUp(1);
    arena.practice(a, { fee: 20 });
    pass(4000);
    market.held = true;
    const [match] = arena.matches, player = match.players.get(a), { price } = match, minute = Math.floor(arena.now() / 60000) * 60;
    arena.act(a, (p) => p.order(1, 1));
    arena.act(a, (p) => p.setLevels({ stop: price - 4 }));
    match.missed([{ time: minute, open: price, high: price, low: price, close: price }, { time: minute + 60, open: price, high: price, low: price - 50, close: price }]);
    assert.equal(player.trader.position, 0);
    assert.equal(player.trader.banked, -4 * match.terms.point);
  });
  test("bots make the same trades on every copy of the same prices", () => {
    const market = fakeMarkets().nas, terms = evaluationFor(20), clock = { starts: MONDAY, seconds: 120 };
    const one = new Bot(market, 7, 0, terms, clock), two = new Bot(market, 7, 0, terms, clock);
    for (let i = 1; i <= 120; i++) { market.step(MONDAY + i * 1000); one.run(MONDAY + i * 1000); }
    two.run(MONDAY + 120_000);
    assert.ok(one.trades > 0);
    assert.deepEqual([one.banked, one.trades, one.position], [two.banked, two.trades, two.position]);
  });
  test("orders use the server's price, whatever the page says", () => {
    const { arena, users: [a], pass, market } = setUp(1);
    market.held = true;
    arena.practice(a, { fee: 20 });
    refuses(() => arena.act(a, (p) => p.order(1, 1)), /hasn't started/);
    pass(5000);
    const [match] = arena.matches, state = arena.act(a, (p) => p.order(1, 3));
    assert.equal(state.average, match.market.price);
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
  test("three tie in a group of six and share a reward", () => {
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

describe("larger evaluations", () => {
  // Two people in a $200 evaluation that has started.
  const larger = (now) => {
    const all = setUp(2, now);
    for (const id of all.users) all.arena.wait(id, { most: 200 });
    for (const id of all.users) all.arena.agree(id, { fee: 200 });
    all.pass(5000);
    return { ...all, match: [...all.arena.matches][0] };
  };
  test("nobody is ever sent the other trader's balance before the end", () => {
    const { arena, users: [a, b], heard, pass, match, last } = larger();
    match.players.get(b).trader.banked = 77_777;
    pass(3000);
    arena.askToEnd(b);
    pass(3000);
    assert.ok(heard[a].some((m) => m.t === "scores"));
    assert.ok(!JSON.stringify([heard[a], arena.where(a)]).includes("77777"));
    assert.equal(match.scores(b).find((s) => s.you).score, 77_777);
    arena.accept(a);
    pass(200);
    assert.equal(last(a, "result").traders.find((t) => !t.you).score, 77_777);
  });
  test("asking to end stops that trader and gives the other 60 minutes", () => {
    const { arena, store, users: [a, b], pass, match, clock, money, last } = larger();
    arena.act(a, (p) => p.order(1, 2));
    arena.askToEnd(a);
    const me = match.players.get(a), asked = clock.now;
    assert.deepEqual([me.trader.position, me.locked, match.ends], [0, true, asked + 3_600_000]);
    refuses(() => arena.act(a, (p) => p.order(1, 1)), /asked to end/);
    refuses(() => arena.askToEnd(a), /asked to end/);
    refuses(() => arena.accept(a), /asked to end/);
    refuses(() => arena.askToEnd(b), /accept/);
    assert.deepEqual([last(b, "ending").by, last(b, "ending").you, last(a, "ending").you], ["Trader0", false, true]);
    arena.act(b, (p) => p.order(1, 1));
    Object.assign(me.trader, { banked: 1000, trades: 1 });
    pass(3_598_000, 1000);
    assert.equal(arena.matches.size, 1);
    pass(3000, 1000);
    assert.equal(arena.matches.size, 0);
    assert.deepEqual([last(a, "result").result, last(a, "result").how, money(a), money(b)], ["Won", "", 1180, 800]);
    assert.deepEqual(store.audit(), []);
  });
  test("accepting ends it straight away", () => {
    const { arena, users: [a, b], pass, match, last, money } = larger();
    refuses(() => arena.accept(b), /Nobody has asked/);
    arena.askToEnd(a);
    Object.assign(match.players.get(b).trader, { banked: 1000, trades: 1 });
    arena.accept(b);
    pass(100);
    assert.deepEqual([last(b, "result").result, last(b, "result").how, money(a), money(b)], ["Won", "agreed", 800, 1180]);
  });
  test("the 60 minutes never run past the end of the session", () => {
    const { arena, users: [a], match, pass } = larger(Date.parse("2027-01-04T19:45:00Z"));
    pass(20 * 60_000, 5000);
    arena.askToEnd(a);
    assert.equal(new Date(match.ends).toISOString(), "2027-01-04T20:50:00.000Z");
  });
  test("if the other trader leaves after you ask, it ends", () => {
    const { arena, users: [a, b], pass, last } = larger();
    arena.askToEnd(a);
    arena.leave(b);
    pass(200);
    assert.equal(last(a, "result").result, "Lost"); // leaving never hands over a pass
  });
  test("they only start while the session is open, and smaller ones can't end early", () => {
    const { arena, users: [a, b], pass } = setUp(2, Date.parse("2027-01-04T23:00:00Z"));
    refuses(() => arena.practice(a, { fee: 200 }), /closed/);
    refuses(() => arena.wait(a, { most: 200 }), /closed/);
    for (const id of [a, b]) arena.wait(id, { fee: 20 });
    pass(5000);
    refuses(() => arena.askToEnd(a), /over \$100/);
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
    assert.equal([...arena.matches][0].market.id, "nas");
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
    for (const wrong of [{ fee: 7 }, { fee: -5 }, { fee: "20" }, { fee: 20, size: 3 }, { fee: 0 }, {}, { fee: 20.5 }, { most: 200, least: 300 }, { most: 200, least: 50 }, { most: 200, size: 4 }, { fee: 20, market: "gold" }, { fee: 20, market: "constructor" }, { fee: 20, least: 5 }]) assert.throws(() => arena.wait(b, wrong), undefined, JSON.stringify(wrong));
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
    const store = new Store(openFile(":memory:")), clock = { now: MONDAY }, arena = new Arena(store, { now: () => clock.now, markets: fakeMarkets() });
    const id = Number(store.run("INSERT INTO users (name, name_key, password, recovery, created) VALUES ('A', 'a', 'none', 'none', 0)").lastInsertRowid);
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
  const running = await start({ open: true, port: 0, file: ":memory:", origins: ["https://good.example"], markets: options.markets ?? fakeMarkets(Date.now()), ...options });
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

describe("DualPoints and records", () => {
  test("finishing and passing earn points, and badges need them", async () => {
    const { arena, store, users: [a], finish, last } = setUp(1), accounts = new Accounts(store);
    assert.throws(() => accounts.badges(a, { badges: ["s1"] }), /can't wear/);
    arena.practice(a, { fee: 20, bots: ["Kage"] });
    const [match] = arena.matches;
    assert.deepEqual(match.bots.map((b) => b.name), ["Kage"]);
    finish(match, { [a]: [100, 3] });
    assert.deepEqual([last(a, "result").gained, last(a, "result").account.points, last(a, "result").rules], [15, 15, { target: true, loss: true, trades: true }]);
    assert.deepEqual(accounts.badges(a, { badges: ["s1"] }).badges, ["s1"]);
    for (const badges of [["chud"], ["s1", "s1"], "s1", [5], [null], ["__proto__"]]) assert.throws(() => accounts.badges(a, { badges }));
    arena.practice(a, { fee: 20 });
    arena.leave(a);
    arena.step();
    assert.equal(accounts.show(a).points, 15); // leaving earns nothing
    const [left, passed] = accounts.history(a);
    assert.deepEqual([passed.rival, passed.bot, passed.mine, passed.change, passed.result], ["Kage", true, 100, 18, "Won"]);
    assert.deepEqual([left.change, left.result], [-20, "Lost"]);
    assert.ok(accounts.leaderboard(a)[0].you && !accounts.leaderboard()[0].you);
    for (const bots of [["Nobody"], ["Kage", "Mizu"], "Kage", []]) assert.throws(() => arena.practice(a, { fee: 20, bots }), /practice bots/);
    assert.deepEqual(store.audit(), []);
  });
});

describe("friends again, and deleting an account", () => {
  test("the first to ask makes the invite and the others land in it", () => {
    const { arena, users: [a, b, c], finish, store } = setUp(3);
    assert.throws(() => arena.again(a), /new invite/);
    const { code } = arena.openRoom(a, { fee: 20 }).room;
    assert.ok(arena.where(a).room.mine);
    arena.joinRoom(b, { code, fee: 20 });
    assert.ok(!arena.where(b).room.mine);
    arena.startRoom(a);
    finish([...arena.matches][0], { [a]: [100, 3], [b]: [0, 0] });
    assert.equal(arena.again(b).room.names.length, 1);
    assert.equal(arena.again(a).room.names.length, 2);
    assert.throws(() => arena.again(c), /new invite/);
    arena.startRoom(b);
    assert.equal(arena.where(a).kind, "match");
    assert.deepEqual(store.audit(), []);
  });
  test("deleting needs the password, removes the name everywhere and can't be logged into", async () => {
    const { arena, store, users: [x], finish } = setUp(1), accounts = new Accounts(store, undefined, true);
    const { account: { id }, recovery } = await accounts.create({ name: "Going Away", password: "long enough" });
    arena.practice(id, { fee: 20 });
    finish([...arena.matches][0], { [id]: [100, 3] });
    await assert.rejects(accounts.confirm(id, { password: "wrong one" }), /isn't right/);
    await accounts.confirm(id, { password: "long enough" });
    accounts.remove(id);
    assert.ok(!JSON.stringify([store.all("SELECT * FROM users"), store.all("SELECT * FROM seats")]).includes("Going Away"));
    for (const name of ["Going Away", `Deleted ${id}`]) {
      await assert.rejects(accounts.logIn({ name, password: "long enough" }), /isn't right/);
      await assert.rejects(accounts.logIn({ name, password: "" }), /isn't right/);
      await assert.rejects(accounts.recover({ name, recovery, next: "another long one" }), /isn't right/);
    }
    await assert.rejects(accounts.create({ name: "Deleted 99", password: "long enough" }), /isn't available/);
    assert.equal(accounts.leaderboard().length, 0);
    assert.deepEqual(store.audit(), []);
  });
});

describe("the private section", () => {
  const CODES = { mode: "test", code: "come on in", ownerCode: "the owner's own" }, SECRET = "what they sign with";
  const OURS = "0x6923831ACf5c327260D7ac7C9DfF5b1c3cB3C7D7", THEIRS = "0x7A1F20C4D58E9B0A3C6D4E2F1B8A5C7D9E0F1234";
  const DESTINATION = `${OURS}@eip155:11155111#80B12379:0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`;
  // Stands in for Request Network. pay() is a customer, or the owner, paying a page.
  function fakeRequest() {
    const pages = new Map(), net = { pages, down: false, asked: 0, settings: { clientId: "cli_test", destination: DESTINATION, secret: SECRET } };
    net.settings.ask = async (url, { method, headers, body }) => {
      net.asked++;
      if (net.down) throw new Error("no connection");
      assert.equal(headers["x-client-id"], "cli_test");
      const path = url.replace("https://api.request.network/v2/", ""), say = (status, told) => new Response(JSON.stringify(told), { status });
      if (method === "POST") {
        const id = `request${pages.size + 1}`, sent = JSON.parse(body);
        pages.set(id, { path, sent, paid: false });
        return say(201, { requestIds: [id], securePaymentUrl: `https://pay.request.network/?token=${id}`, token: id });
      }
      const page = pages.get(path.replace("request/", ""));
      return page ? say(200, { requestId: path.replace("request/", ""), hasBeenPaid: page.paid, txHash: page.paid ? "0xabc" : null, payerAddress: page.paid ? page.wallet : null }) : say(404, {});
    };
    net.last = () => [...pages.keys()].at(-1);
    net.pay = (id = net.last(), wallet = THEIRS) => { Object.assign(pages.get(id), { paid: true, wallet }); return id; };
    return net;
  }
  // Someone adds money, all the way through.
  async function add(cash, net, user, amount) {
    await cash.deposit(user, { amount });
    net.pay();
    cash.asked.clear();
    await cash.lookFor(user);
  }
  // An arena with the section switched on, and everyone inside with $50 in it.
  // fund: what the owner has put in to pay rewards from.
  async function inside(people = 2, each = 50, fund = 1000) {
    const s = setUp(people), net = fakeRequest(), cash = s.arena.cash = new Cash(s.store, { ...CODES, request: net.settings });
    for (const user of s.users) {
      cash.unlock(user, { code: CODES.code });
      cash.agree(user, { adult: true, rules: true });
      if (each) await add(cash, net, user, each);
    }
    const books = () => { cash.unlock(s.users[0], { code: CODES.ownerCode }); return cash.books(s.users[0]); };
    if (fund) { books(); cash.fill(s.users[0], { amount: fund }); }
    return { ...s, cash, net, books, held: (user) => s.store.balance(user, "cash") / 100 };
  }
  test("real money needs its credentials, and wrong modes are refused", async () => {
    const { store } = setUp(0);
    assert.throws(() => new Cash(store, { mode: "live" }), /Real money needs/);
    for (const mode of ["real", "on", "TEST", "LIVE"]) assert.throws(() => new Cash(store, { mode }), /There is no/);
    assert.throws(() => new Cash(store, { mode: "test", code: "short" }), /8 characters/);
    assert.throws(() => new Cash(store, { mode: "test", code: "the same one", ownerCode: "the same one" }), /different/);
    assert.equal(new Cash(store).mode, "off");
    // Only coins on the practice network, and only when it's set up whole.
    const { clientId, destination } = fakeRequest().settings, made = (request) => () => new Cash(store, { ...CODES, request });
    assert.throws(made({ clientId, destination: destination.replace("11155111", "1") }), /Real money isn't allowed/);
    assert.throws(made({ clientId, destination: destination.replace("11155111", "8453") }), /Real money isn't allowed/);
    assert.throws(made({ clientId, destination: destination.replace("7238", "7239") }), /isn't for a coin/);
    for (const wrong of [{ clientId }, { destination }, { clientId, destination: OURS }]) assert.throws(made(wrong), /both have to be set/);
    assert.equal(new RequestNetwork().ready, false);
  });
  test("with wrong settings only this section is off", async (t) => {
    const told = t.mock.method(console, "error", () => {}), s = await online({ cash: { ...CODES, mode: "real" } });
    t.after(s.stop);
    const { body: { token } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.equal((await s.ask("POST", "/api/cash/unlock", { token, body: { code: CODES.ownerCode } })).status, 403);
    assert.match(told.mock.calls[0].arguments[0], /There is no/);
  });
  test("is closed without the code, the rules, or when switched off", async () => {
    const { store, users: [a], arena } = setUp(1), cash = arena.cash = new Cash(store, CODES);
    await rejects(() => cash.deposit(a, { amount: 10 }), /private/);
    refuses(() => cash.agree(a, { adult: true, rules: true }), /private/);
    for (const code of ["wrong", "", "come on i"]) refuses(() => cash.unlock(a, { code }), /isn't right/);
    for (const code of [null, 5, undefined, {}]) refuses(() => cash.unlock(a, { code }), /Enter the code/);
    refuses(() => new Cash(store, { mode: "test" }).unlock(a, { code: "" }), /isn't right/); // no code set: nobody gets in
    assert.deepEqual(cash.show(a), { mode: "test", inside: false });
    cash.unlock(a, { code: ` ${CODES.code} ` });
    await rejects(() => cash.deposit(a, { amount: 10 }), /rules/);
    refuses(() => cash.agree(a, { adult: true }), /both/);
    refuses(() => arena.wait(a, { fee: 5, money: "cash" }), /rules/);
    cash.agree(a, { adult: true, rules: true });
    assert.equal(cash.show(a).owner, false);
    refuses(() => cash.books(a), /owner/);
    await rejects(() => cash.refuse(a, { id: 1 }), /owner/);
    await rejects(() => cash.payOut(a, { id: 1 }), /owner/);
    cash.mode = "off";
    await rejects(() => cash.deposit(a, { amount: 10 }), /switched off/);
    refuses(() => cash.unlock(a, { code: CODES.code }), /switched off/);
  });
  test("adding money: nothing counts until it's paid, and only once", async () => {
    const { cash, net, users: [a, b], held, store, books } = await inside(2, 0);
    for (const amount of [0, 4.99, -5, 5.001, "10", NaN, Infinity, null, 1e20]) await assert.rejects(() => cash.deposit(a, { amount }), undefined, String(amount));
    assert.equal(net.pages.size, 0);
    const { payments: [{ id, url, coin }] } = await cash.deposit(a, { amount: 12.34 });
    assert.deepEqual([url, coin], ["https://pay.request.network/?token=request1", "USDC"]);
    assert.deepEqual(net.pages.get("request1").sent, { requests: [{ destinationId: DESTINATION, amount: "12.34" }], reference: `deposit-${id}` }, "nothing about the person is sent");
    await cash.lookFor(a);
    assert.equal(held(a), 0);
    refuses(() => cash.cancel(b, { id }), /isn't waiting/);
    net.pay();
    const asked = net.asked;
    await cash.lookFor(a);
    assert.deepEqual([net.asked, held(a)], [asked, 0], "it isn't asked about again straight away");
    cash.asked.clear();
    await Promise.all([cash.lookFor(a), cash.lookFor(a), cash.lookFor(a)]);
    assert.deepEqual([held(a), held(b), cash.show(a).payments.length, cash.show(a).wallet], [12.34, 0, 0, THEIRS]);
    cash.asked.clear();
    await cash.lookFor(a);
    assert.equal(held(a), 12.34);
    refuses(() => cash.cancel(a, { id }), /isn't waiting/);
    await rejects(() => cash.deposit(a, { amount: 87.67 }), /\$87.66 more today/);
    const other = (await cash.deposit(a, { amount: 87.66 })).payments[0];
    await rejects(() => cash.deposit(a, { amount: 5 }), /limit/);
    refuses(() => cash.canClose(a), /money out first/);
    assert.equal(cash.cancel(a, { id: other.id }).left, 87.66);
    // Paid after it was cancelled: the money did arrive, so it still counts.
    net.pay();
    cash.step();
    await new Promise((go) => setTimeout(go, 20));
    assert.deepEqual([held(a), books().added, books().off], [100, 100, 0]);
    assert.equal(store.balance(a), 1000_00, "demo credits don't change");
    assert.deepEqual(store.audit(), []);
  });
  test("adding money: two at once can't pass the daily limit, and a failed one leaves nothing", async (t) => {
    t.mock.method(console, "error", () => {});
    const { cash, net, users: [a], held } = await inside(1, 0);
    const both = await Promise.allSettled([cash.deposit(a, { amount: 60 }), cash.deposit(a, { amount: 60 })]);
    assert.deepEqual(both.map((r) => r.status), ["fulfilled", "rejected"]);
    cash.cancel(a, { id: cash.show(a).payments[0].id });
    net.down = true;
    await rejects(() => cash.deposit(a, { amount: 10 }), /isn't answering/);
    assert.deepEqual([cash.show(a).payments.length, cash.show(a).left, held(a)], [0, 100, 0]);
    // Anywhere but their own page is refused.
    net.down = false;
    cash.request.ask = async () => new Response(JSON.stringify({ requestIds: ["x"], securePaymentUrl: "https://pay.request.network.evil.example/" }));
    await rejects(() => cash.deposit(a, { amount: 10 }), /isn't answering/);
    cash.request = new RequestNetwork();
    await rejects(() => cash.deposit(a, { amount: 10 }), /isn't set up/);
  });
  test("taking money out: back to the wallet it came from, signed by the owner", async (t) => {
    t.mock.method(console, "error", () => {});
    const { cash, net, users: [a, b], held, books, store } = await inside();
    refuses(() => cash.withdraw(b, { amount: 50.01 }), /enough/);
    assert.equal(cash.show(b).payments.length, 0, "a refused one leaves nothing behind");
    const mine = cash.withdraw(b, { amount: 30, wallet: OURS });
    assert.deepEqual([mine.balance, mine.payments[0].wallet], [20, THEIRS], "nobody can choose another wallet");
    refuses(() => cash.canClose(b), /withdrawal waiting/);
    const { requests: [asked], leaving, off } = books();
    assert.deepEqual([asked.amount, asked.wallet, asked.url, leaving, off], [30, THEIRS, null, 30, 0]);
    await rejects(() => cash.payOut(b, { id: asked.id }), /owner/);
    net.down = true;
    await rejects(() => cash.payOut(a, { id: asked.id }), /isn't answering/);
    net.down = false;
    const twice = await Promise.allSettled([cash.payOut(a, { id: asked.id }), cash.payOut(a, { id: asked.id })]), made = net.pages.size;
    assert.deepEqual(twice.map((r) => r.status), ["fulfilled", "rejected"]);
    const { url } = (await cash.payOut(a, { id: asked.id })).requests[0];
    assert.deepEqual([url, net.pages.size], [`https://pay.request.network/?token=${net.last()}`, made], "the same page every time");
    assert.deepEqual(net.pages.get(net.last()).sent, { recipient: THEIRS, creatorWalletAddress: OURS, network: "sepolia", currency: "fUSDC-sepolia", amount: "30.00", reference: `withdrawal-${asked.id}` });
    assert.equal(cash.show(b).payments[0].url, null, "only the owner gets the page");
    net.down = true;
    await rejects(() => cash.refuse(a, { id: asked.id }), /isn't answering/); // it may have been paid
    net.down = false;
    assert.equal((await cash.refuse(a, { id: asked.id })).leaving, 0);
    assert.equal(held(b), 50);
    await rejects(() => cash.refuse(a, { id: asked.id }), /isn't waiting/);
    await rejects(() => cash.payOut(a, { id: asked.id }), /isn't waiting/);
    cash.withdraw(b, { amount: 50 });
    const next = books().requests[0].id;
    await cash.payOut(a, { id: next });
    net.pay();
    await rejects(() => cash.refuse(a, { id: next }), /just been paid/);
    const after = books();
    assert.deepEqual([held(b), after.out, after.leaving, after.balances, after.off, after.wrong], [0, 50, 0, 50, 0, 0]);
    assert.deepEqual(store.audit(), []);
  });
  test("taking money out needs a wallet that paid in", async () => {
    const { cash, net, users: [a] } = await inside(1, 0);
    await cash.deposit(a, { amount: 20 });
    net.pay(undefined, null); // they don't always know
    await cash.lookFor(a);
    assert.deepEqual([cash.show(a).balance, cash.show(a).wallet], [20, null]);
    refuses(() => cash.withdraw(a, { amount: 20 }), /haven't paid from one/);
  });
  test("an evaluation uses test money only, and every cent is accounted for", async () => {
    const { arena, cash, users: [a, b], held, finish, books, last, store, money } = await inside();
    refuses(() => arena.wait(a, { most: 150, least: 150, money: "cash" }), /up to \$100/);
    refuses(() => arena.wait(a, { fee: 100, money: "cash" }), /enough money/);
    refuses(() => arena.wait(a, { fee: 20, money: "gold" }), /demo or cash/);
    arena.wait(a, { fee: 20, money: "cash" });
    assert.deepEqual(arena.openSeats(b), [{ fee: 20, size: 2, market: "nas", waiting: 1 }]);
    assert.deepEqual(arena.openSeats(a), []);
    arena.wait(b, { fee: 20, money: "cash" });
    const { match } = arena.places.get(a);
    assert.equal(arena.where(b).match.money, "cash");
    assert.deepEqual([held(a), held(b), money(a), cash.show(a).held, books().held, books().off], [30, 30, 1000, 20, 40, 0]);
    finish(match, { [a]: [150, 3], [b]: [10, 3] });
    assert.deepEqual([held(a), held(b), money(a), money(b)], [68, 30, 1000, 1000]);
    assert.deepEqual([last(a, "result").money, last(a, "result").payment, last(a, "result").account.cash.balance], ["cash", 38, 68]);
    const now = books();
    assert.deepEqual([now.added, now.balances, now.held, now.fees, now.off, now.evaluations], [100, 98, 0, 40, 0, 1]);
    assert.deepEqual([now.filled, now.fund, now.aside, now.rewards], [1000, 962, 0, 38], "the reward came from the fund, and both fees are the firm's");
    assert.deepEqual(store.audit(), []);
  });
  test("an evaluation can't start until its reward is set aside", async () => {
    const { arena, cash, users: [a, b], held, finish, books, store } = await inside(2, 50, 0);
    refuses(() => arena.wait(a, { fee: 20, money: "cash" }), /can't be set aside/);
    assert.equal(arena.where(a)?.kind ?? "none", "none");
    books(); cash.fill(a, { amount: 40 });
    const [free, aside] = [() => books().fund, () => books().aside];
    for (const user of [a, b]) arena.wait(user, { fee: 20, money: "cash" });
    assert.deepEqual([free(), aside(), books().off], [0, 40, 0]);
    finish(arena.places.get(a).match, { [a]: [10, 3], [b]: [10, 3] }); // nobody passes
    assert.deepEqual([free(), aside(), books().fees, held(a), books().off], [40, 0, 40, 30, 0], "fees don't go into the fund");
    for (const user of [a, b]) arena.wait(user, { fee: 20, money: "cash" });
    finish(arena.places.get(a).match, { [a]: [150, 3], [b]: [150, 3] }); // a tie
    assert.deepEqual([free(), held(a), held(b), books().off], [0, 30, 30, 0]);
    refuses(() => arena.wait(a, { fee: 20, money: "cash" }), /can't be set aside/);
    assert.throws(() => store.run("UPDATE fund SET amount = 1"), /permanent/);
    assert.throws(() => store.run("DELETE FROM fund"), /permanent/);
  });
  test("if the fund runs out while people wait, nobody is charged", async () => {
    const { arena, cash, users, held, books } = await inside(4, 50, 40), [a, b, c, d] = users;
    arena.wait(a, { fee: 20, money: "cash" });
    arena.wait(b, { fee: 20, money: "cash", market: "btc" });
    arena.wait(c, { fee: 20, money: "cash" }); // takes the $40
    refuses(() => arena.wait(d, { fee: 20, money: "cash", market: "btc" }), /can't be set aside/);
    assert.deepEqual([held(b), held(d)], [50, 50]);
    refuses(() => arena.start({ mode: "people", fee: 20, size: 2, market: "btc", money: "cash", users: [b, d] }), /Nobody was charged/);
    assert.deepEqual([held(b), held(d), books().aside, books().off], [50, 50, 40, 0]);
  });
  test("only the owner can fill the fund, with a sensible amount", async () => {
    const { cash, users: [a, b], books } = await inside();
    refuses(() => cash.fill(b, { amount: 50 }), /owner/);
    for (const amount of [0, -5, 4.99, "50", null, NaN, 10000.01]) assert.throws(() => cash.fill(a, { amount }), { name: "Error", message: /amount|at a time/ });
    assert.equal(books().filled, 1000);
  });
  test("evaluations from before the fund still add up", async () => {
    const { arena, users: [a, b], finish, books, store } = await inside();
    for (const user of [a, b]) arena.wait(user, { fee: 20, money: "cash" });
    finish(arena.places.get(a).match, { [a]: [150, 3], [b]: [10, 3] });
    store.run("DROP TRIGGER keep_whole_fund");
    store.run("DELETE FROM fund");
    for (let i = 0; i < 2; i++) new Store(store.db);
    assert.deepEqual([books().filled, books().fund, books().rewards, books().off], [38, 0, 38, 0]);
  });
  test("demo credits and test money are never matched with each other", async () => {
    const { arena, users: [a, b, c] } = await inside(3);
    arena.wait(a, { fee: 20, money: "cash" });
    arena.wait(b, { fee: 20 });
    assert.deepEqual([a, b].map((u) => arena.where(u).kind), ["wait", "wait"]);
    arena.wait(c, { fee: 20, money: "cash" });
    assert.deepEqual([a, b, c].map((u) => arena.where(u).kind), ["match", "wait", "match"]);
  });
  test("a match that's called off gives the test money back", async (t) => {
    t.mock.method(console, "error", () => {});
    const { arena, users: [a, b], held, books, store } = await inside();
    for (const user of [a, b]) arena.wait(user, { fee: 50, money: "cash" });
    assert.equal(held(a), 0);
    arena.fail(arena.places.get(a).match, new Error("test"));
    assert.deepEqual([held(a), held(b), books().off, books().held], [50, 50, 0, 0]);
    assert.deepEqual(store.audit(), []);
  });
  test("messages from Request Network add nothing by themselves", async (t) => {
    t.mock.method(console, "error", () => {});
    const { cash, net, users: [a, b], held, store } = await inside(2, 0);
    await cash.deposit(a, { amount: 20 });
    const requestId = net.last(), tell = (changes, secret = SECRET) => { const text = typeof changes === "string" ? changes : JSON.stringify({ event: "payment.confirmed", requestId, amount: "20", ...changes }); return cash.hear(text, sign(text, secret)); };
    // Signed by someone else, or not at all.
    await rejects(() => tell({}, "a stranger's guess"), /isn't signed/);
    const text = JSON.stringify({ event: "payment.confirmed", requestId }), good = sign(text, SECRET);
    for (const signature of [undefined, null, "", "0".repeat(64), good.slice(1), good.toUpperCase(), `${good}00`]) await rejects(() => cash.hear(text, signature), /isn't signed/);
    await rejects(() => cash.hear(`${text} `, good), /isn't signed/);
    assert.equal(genuine(text, sign(text, ""), ""), false, "no secret means nothing is genuine");
    // Signed, but Request Network says it hasn't been paid.
    await tell({});
    await tell({ amount: "1000000", totalAmountPaid: "1000000" });
    assert.equal(held(a), 0);
    for (const odd of ["", "{", "null", "[]", "5"]) assert.deepEqual(await tell(odd), { ok: true });
    for (const change of [{ event: "payment.failed" }, { event: "constructor" }, { requestId: "someone else's" }, { requestId: 5 }, { requestId: null }]) await tell(change);
    net.pay();
    await tell({ event: "payment.partial" });
    assert.equal(held(a), 0);
    net.down = true;
    await rejects(() => tell({}), /isn't answering/); // so that they try again
    net.down = false;
    await Promise.all([tell({ amount: "1000000" }), tell({}), tell({})]);
    await tell({});
    assert.deepEqual([held(a), held(b)], [20, 0], "once, and only what the page was for");
    assert.deepEqual(store.audit(), []);
    cash.mode = "off";
    await rejects(() => tell({}), /switched off/);
  });
  test("over the internet: the codes, the password and the limits", async (t) => {
    const net = fakeRequest(), s = await online({ cash: { ...CODES, request: net.settings } });
    t.after(s.stop);
    const people = [];
    for (const name of ["Teshi", "Kanin"]) people.push((await s.ask("POST", "/api/account", { body: { name, password: "correct horse" } })).body.token);
    const [a, b] = people, post = (token, path, body = {}) => s.ask("POST", `/api/cash/${path}`, { token, body });
    assert.equal((await s.ask("GET", "/api/cash")).status, 401);
    assert.equal((await post(a, "deposit", { amount: 10 })).status, 403);
    assert.equal((await post(a, "unlock", { code: CODES.ownerCode })).body.owner, true);
    await post(a, "agree", { adult: true, rules: true });
    assert.equal((await post(a, "deposit", { amount: 10 })).body.payments.length, 1);
    for (const gone of ["pretend", "rehearse", "decide"]) assert.equal((await post(a, gone, { id: 1 })).status, 404, gone);
    const text = JSON.stringify({ event: "payment.confirmed", requestId: net.pay() }), tell = (signature) => s.ask("POST", "/api/request-network", { raw: text, headers: { "x-request-network-signature": signature } });
    assert.equal((await tell("0".repeat(64))).status, 401);
    assert.equal((await tell(sign(text, SECRET))).status, 200);
    assert.equal((await s.ask("GET", "/api/cash", { token: a })).body.balance, 10);
    assert.equal((await post(a, "withdraw", { amount: 10, password: "nope" })).status, 403);
    assert.equal((await post(a, "withdraw", { amount: 10, password: "correct horse" })).body.balance, 0);
    assert.equal((await s.ask("POST", "/api/account/delete", { token: a, body: { password: "correct horse" } })).status, 409);
    assert.equal((await s.ask("GET", "/api/cash/books", { token: a })).body.leaving, 10);
    assert.equal((await s.ask("GET", "/api/cash/books", { token: b })).status, 403);
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push((await post(b, "unlock", { code: "guess" })).status);
    assert.deepEqual([tries.slice(0, 9).every((n) => n === 403), tries.at(-1)], [true, 429]);
    for (const secret of [CODES.code, CODES.ownerCode, SECRET]) assert.ok(!JSON.stringify(s.store.all("SELECT * FROM users")).includes(secret));
    assert.equal(CASH.DAILY, 100_00);
  });
});

// Real money, with everything filled in and a made-up real network. None of this is
// true in the project itself, and the first test checks that.
describe("real money, once it's switched on", () => {
  const WALLET = "0x6923831ACf5c327260D7ac7C9DfF5b1c3cB3C7D7", THEIRS = "0x7A1F20C4D58E9B0A3C6D4E2F1B8A5C7D9E0F1234", TOKEN = `0x${"ab".repeat(20)}`;
  const networks = { 999999: { name: "made-up", label: "a made-up network", coins: { [TOKEN]: { coin: "USDC", id: "USDC-made-up" } } } };
  function live(changes = {}, requests = {}) {
    const pages = new Map();
    const ask = async (url, { method }) => {
      if (method === "POST") { const id = `r${pages.size + 1}`; pages.set(id, false); return new Response(JSON.stringify({ requestIds: [id], securePaymentUrl: `https://pay.request.network/?token=${id}` })); }
      return new Response(JSON.stringify({ hasBeenPaid: pages.get(url.split("/").at(-1)), payerAddress: THEIRS, txHash: "0xabc" }));
    };
    return { pages, settings: { mode: "live", code: "come on in", ownerCode: "the owner's own", request: { clientId: "cli_test", destination: `${WALLET}@eip155:999999#80B12379:${TOKEN}`, secret: "signed", networks, ask, ...requests }, ...changes } };
  }
  const fresh = () => new Store(openFile(":memory:"));
  test("real money needs a real network and credentials, and refuses the practice one", () => {
    const base = `${WALLET}@eip155:8453#80B12379:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`;
    // The practice network can't be used for real money, and unknown ones are refused.
    assert.throws(() => new Cash(fresh(), live({}, { networks: undefined, destination: `${WALLET}@eip155:11155111#80B12379:0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238` }).settings), /isn't on a real network/);
    assert.throws(() => new Cash(fresh(), live({}, { networks: undefined, destination: `${WALLET}@eip155:999999#80B12379:${TOKEN}` }).settings), /isn't on a real network/);
    assert.equal(new Cash(fresh(), live({}, { networks: undefined, destination: base }).settings).request.network.name, "base");
    assert.throws(() => new Cash(fresh(), live({}, { clientId: "", destination: "" }).settings), /Real money needs/);
    assert.equal(new Cash(fresh(), live({}, { secret: "" }).settings).live, true); // the webhook is optional
    assert.equal(new Cash(fresh(), live().settings).live, true);
  });
  test("test money can never turn into real money, or the other way round", () => {
    const used = fresh(), other = fresh(), old = fresh();
    new Cash(used, { mode: "test" });
    assert.throws(() => new Cash(used, live().settings), /has test money in it/);
    new Cash(other, live().settings);
    assert.throws(() => new Cash(other, { mode: "test" }), /has live money in it/);
    old.addToFund(500); // from before databases were marked
    assert.throws(() => new Cash(old, live().settings), /has test money in it/);
    assert.throws(() => used.run("UPDATE cash_kind SET kind = 'live'"), /never turns/);
    assert.throws(() => used.run("DELETE FROM cash_kind"), /never turns/);
  });
  test("a customer pays, passes and is paid, without a code or any free credits", async () => {
    const { store, arena, users: [a, b], finish } = setUp(2), { pages, settings } = live(), cash = arena.cash = new Cash(store, settings), had = store.balance(a);
    cash.unlock(a, { code: settings.ownerCode });
    await rejects(() => cash.deposit(a, { amount: 20 }), /accept the rules/);
    for (const user of [a, b]) {
      cash.agree(user, { adult: true, rules: true });
      await cash.deposit(user, { amount: 20 });
      pages.set([...pages.keys()].at(-1), true);
      await cash.lookFor(user);
      assert.equal(cash.show(user).balance, 20);
    }
    refuses(() => cash.books(b), /owner/);
    for (const other of [() => arena.practice(a, { fee: 20 }), () => arena.openRoom(a, { fee: 20 })]) refuses(other, /only against other traders/);
    refuses(() => arena.wait(a, { fee: 20, money: "demo" }), /paid from your balance/);
    refuses(() => arena.wait(a, { most: 150, least: 150 }), /up to \$100/);
    refuses(() => arena.wait(a, { fee: 20 }), /can't be set aside/);
    cash.fill(a, { amount: 40 });
    for (const user of [a, b]) arena.wait(user, { fee: 20 });
    finish(arena.places.get(a).match, { [a]: [150, 3], [b]: [10, 3] });
    assert.deepEqual([cash.show(a).balance, cash.show(b).balance, store.balance(a)], [38, 0, had]);
    cash.withdraw(a, { amount: 38 });
    await cash.payOut(a, { id: cash.books(a).requests[0].id });
    pages.set([...pages.keys()].at(-1), true);
    cash.asked.clear();
    await cash.lookFor(a);
    const books = cash.books(a);
    assert.deepEqual([books.added, books.out, books.leaving, books.fees, books.rewards, books.fund, books.off, books.wrong], [40, 38, 0, 40, 38, 2, 0, 0]);
  });
  test("the review copy works like the real thing, with practice coins and nothing real", async (t) => {
    const s = await online({ cash: { mode: "review", code: "come on in", ownerCode: "the owner's own" } });
    t.after(s.stop);
    const { body: { token, account } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.deepEqual([account.balance, account.cash.mode, account.cash.inside, s.cash.live], [0, "review", true, false]);
    await s.ask("POST", "/api/cash/agree", { token, body: { adult: true, rules: true } });
    assert.match((await s.ask("POST", "/api/cash/deposit", { token, body: { amount: 20 } })).body.error, /isn't set up/);
    assert.equal((await s.ask("POST", "/api/practice", { token, body: { fee: 20 } })).status, 403);
    assert.equal((await s.ask("GET", "/api/cash", { token })).body.seller, null);
    const real = live().settings;
    assert.throws(() => new Cash(fresh(), { ...real, mode: "review", request: { ...real.request, networks: undefined } }), /Real money isn't allowed/);
    assert.throws(() => new Cash(s.store, real), /has test money in it/);
  });
  test("the owners can use their own real money, in a copy only their code opens", async (t) => {
    const ask = live().settings.request.ask, base = (chain, token) => `${WALLET}@eip155:${chain}#80B12379:${token}`, USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
    const own = { mode: "own", door: true, ownerCode: "the owner's own", request: { clientId: "cli_test", destination: base(8453, USDC), ask } };
    for (const wrong of [{ door: false }, { code: "come on in" }]) assert.throws(() => new Cash(fresh(), { ...own, ...wrong }), /only works in a private copy/);
    for (const destination of [base(11155111, "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"), base(1, USDC)]) assert.throws(() => new Cash(fresh(), { ...own, request: { ...own.request, destination } }), /isn't on the Base network/);
    assert.throws(() => new Cash(fresh(), { ...own, request: { ...own.request, destination: base(8453, TOKEN) } }), /isn't for a coin/);
    // Customers now use the same Base network.
    assert.equal(new Cash(fresh(), live({}, { networks: undefined, destination: own.request.destination }).settings).request.network.name, "base");
    for (const mode of ["test", "review"]) assert.throws(() => new Cash(fresh(), { ...own, mode }), /Real money isn't allowed/);
    const s = await online({ cash: own });
    t.after(s.stop);
    const { body: { token, account } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.deepEqual([account.balance, account.cash.mode, s.cash.live], [0, "own", false]);
    await s.ask("POST", "/api/cash/agree", { token, body: { adult: true, rules: true } });
    const { body } = await s.ask("POST", "/api/cash/deposit", { token, body: { amount: 5 } });
    assert.deepEqual([body.coin, body.network, body.payments.length, body.balance], ["USDC", "the Base network", 1, 0]);
    assert.equal((await s.ask("POST", "/api/cash/deposit", { token, body: { amount: 96 } })).status, 409);
    assert.throws(() => new Cash(s.store, { mode: "review" }), /has live money in it/);
  });
  test("Soup is the owner's permanent account, and survives a restart", async (t) => {
    const folder = mkdtempSync(join(tmpdir(), "soup-")), file = join(folder, "own.db");
    const cash = { mode: "own", door: true, ownerCode: "the owner's own", request: { clientId: "cli_test", destination: `${WALLET}@eip155:8453#80B12379:0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, ask: live().settings.request.ask } };
    const open = (s, code) => s.ask("POST", "/api/access", { body: { code } });
    let s = await online({ file, cash });
    t.after(async () => { await s.stop(); rmSync(folder, { recursive: true }); });
    assert.equal((await open(s, "a wrong code")).status, 403);
    for (const name of ["Soup", "s-o-u-p"]) assert.match((await s.ask("POST", "/api/account", { body: { name, password: "correct horse" } })).body.error, /isn't available/);
    const first = (await open(s, " the owner's own ")).body;
    assert.deepEqual([first.account.name, first.account.cash.mode, first.account.balance], ["Soup", "own", 0]);
    const { token } = first, password = "the owner's own";
    assert.equal((await s.ask("GET", "/api/cash/books", { token })).status, 200);
    for (const [path, body] of [["name", { name: "Broth" }], ["account/delete", { password }], ["password", { password, next: "another one" }]]) assert.match((await s.ask("POST", `/api/${path}`, { token, body })).body.error, /permanent/, path);
    s.store.together(() => s.store.move(0, first.account.id, 500, "deposit", null, { money: "cash" }));
    await s.stop();
    // The same after an update, and with a new code.
    s = await online({ file, cash });
    const again = (await open(s, password)).body;
    assert.deepEqual([again.account.id, again.account.cash.balance], [first.account.id, 5]);
    assert.equal((await s.ask("GET", "/api/account", { token })).body.name, "Soup"); // still logged in
    await s.stop();
    s = await online({ file, cash: { ...cash, ownerCode: "a brand new code" } });
    assert.equal((await open(s, password)).status, 403);
    assert.equal((await open(s, "a brand new code")).body.account.cash.balance, 5);
    assert.equal((await s.ask("POST", "/api/login", { body: { name: "Soup", password } })).status, 401);
    assert.equal((await s.ask("POST", "/api/login", { body: { name: "Soup", password: "a brand new code" } })).status, 200);
  });
  test("people are told before they pay if the fund can't cover an evaluation, and who the seller is once that's filled in", () => {
    const store = fresh(), cash = new Cash(store, live().settings);
    assert.equal(cash.upTo(), 0);
    store.addToFund(999);
    assert.equal(cash.upTo(), 0);
    store.addToFund(1);
    assert.equal(cash.upTo(), 5); // $5 one on one sets aside $10
    store.addToFund(190_00);
    assert.equal(cash.upTo(), 100);
    assert.equal(cash.seller, null);
    const seller = { name: "Example Ltd", address: "1 Example Road", email: "help@example.com", phone: "+1 555 0100" };
    assert.deepEqual(new Cash(fresh(), live({ seller }).settings).seller, seller);
    assert.equal(new Cash(fresh(), live({ seller: { ...seller, phone: " " } }).settings).seller, null);
  });
  test("anyone can pay, wherever they are, and taking money out is never blocked", async (t) => {
    const s = await online({ cash: live().settings });
    t.after(s.stop);
    const { body: { token, account } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.deepEqual([account.balance, account.cash.mode, account.cash.inside], [0, "live", true]);
    const from = async (country, path, body = {}) => (await s.app.handle(new Request(`http://x/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), "1.2.3.4", country)).status;
    for (const country of ["US", "MY", "SG", null, ""]) assert.equal(await from(country, "cash/agree", { adult: true, rules: true }), 200, `${country} cash/agree`);
    assert.equal(await from("US", "cash/deposit", { amount: 20 }), 200);
    assert.equal(await from("US", "cash/withdraw", { amount: 20, password: "correct horse" }), 409, "refused for having no wallet, and not for where they are");
  });
});

describe("while evaluations are closed", () => {
  test("nobody gets credits or can start one, but accounts still work", async (t) => {
    const s = await online({ open: false, cash: { mode: "off", code: "come on in", ownerCode: "the owner's own" } });
    t.after(s.stop);
    const { body: { token, account } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.equal(account.balance, 0);
    for (const path of ["practice", "wait", "agree", "rooms", "rooms/join", "rooms/again", "rooms/start"]) {
      const no = await s.ask("POST", `/api/${path}`, { token, body: { fee: 20, size: 2, most: 20, money: "demo" } });
      assert.deepEqual([no.status, no.body.error], [403, "Evaluations aren't open yet."], path);
    }
    assert.equal((await s.ask("POST", "/api/cash/unlock", { token, body: { code: "the owner's own" } })).status, 403);
    assert.equal(s.store.all("SELECT * FROM transfers").length, 0);
    assert.equal((await s.ask("POST", "/api/name", { token, body: { name: "Teshi B" } })).body.name, "Teshi B");
    assert.equal((await s.ask("GET", "/api/leaderboard")).status, 200);
    for (const code of ["come on in", "the owner's own"]) assert.equal((await s.ask("POST", "/api/access", { body: { code } })).status, 200, "the codes still let people in");
  });
});

describe("countries it isn't open in", () => {
  test("Malaysia is shut, apart from the pages that explain things", () => {
    assert.deepEqual(BLOCKED, ["MY"]);
    for (const path of ["/", "/index.html", "/terms.html", "/wallet.html", "/api/account", "/api/stream"]) assert.equal(PRIVATE(path), true, path);
    for (const path of ["/blocked.html", "/api/access", "/api/request-network"]) assert.equal(PRIVATE(path), false, path);
    for (const path of ["/", "/index.html", "/play.html", "/api/account", "/api/stream", "/api/cash/unlock"]) assert.equal(shut("MY", path), true, path);
    for (const path of ["/terms.html", "/privacy.html", "/cookies.html", "/blocked.html", "/api/access", "/api/request-network"]) assert.equal(shut("MY", path), false, path);
    for (const country of ["US", "SG", null, undefined, "T1"]) assert.equal(shut(country, "/play.html"), false, String(country));
  });
  test("a tester's code gives a cookie that works, and guessing is limited", async (t) => {
    const s = await online({ cash: { mode: "test", code: "come on in", ownerCode: "the owner's own" } });
    t.after(s.stop);
    const access = new Access(s.store), ask = (code) => s.ask("POST", "/api/access", { body: { code } });
    const good = await ask("come on in"), cookie = good.headers.get("set-cookie");
    assert.equal(good.status, 200);
    assert.match(cookie, /^dualtrading-access=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax$/);
    assert.equal(good.headers.get("cache-control"), "no-store");
    assert.match((await ask("the owner's own")).headers.get("set-cookie"), /; Max-Age=31536000; HttpOnly; Secure;/, "the owner stays in for a year");
    const token = cookieFrom(new Request("http://x/", { headers: { cookie: `other=1; ${cookie.split(";")[0]}; more=2` } }));
    assert.ok(access.has(token));
    for (const wrong of [null, "", "x".repeat(43), token.toLowerCase()]) assert.equal(access.has(wrong), false);
    assert.ok(!JSON.stringify(s.store.all("SELECT * FROM access")).includes(token), "only a scrambled copy is kept");
    s.store.run("UPDATE access SET expires = ?", Date.now() - 1);
    assert.equal(access.has(token), false);
    for (const wrong of ["guess", "", null]) { const no = await ask(wrong); assert.ok(no.status >= 400); assert.equal(no.headers.get("set-cookie"), null); }
    let last; for (let i = 0; i < 8; i++) last = (await ask("guess")).status;
    assert.equal(last, 429);
  });
  test("with no codes set, nobody gets in that way", async (t) => {
    const s = await online();
    t.after(s.stop);
    for (const code of ["", "undefined", "anything"]) assert.equal((await s.ask("POST", "/api/access", { body: { code } })).status, 403);
  });
});

describe("the web server", () => {
  test("refuses strangers, other websites and broken requests", async (t) => {
    const s = await online();
    t.after(s.stop);
    const { body: { token } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    for (const path of ["/api/account", "/api/wallet", "/api/history", "/api/stream", "/api/rooms"]) assert.equal((await s.ask("GET", path)).status, 401, path);
    for (const path of ["/api/practice", "/api/match/order", "/api/rooms/start"]) assert.equal((await s.ask("POST", path, { token: "x".repeat(43) })).status, 401, path);
    for (const path of ["/", "/data/dualtrading.db", "/../main.js", "/api/constructor", "/api/wallet/withdraw"]) assert.equal((await s.ask("GET", path, { token })).status, 404, path);
    assert.equal((await s.ask("GET", "/api/health", { headers: { Origin: "https://evil.example" } })).headers.get("access-control-allow-origin"), null);
    assert.equal((await s.ask("GET", "/api/health", { headers: { Origin: "https://good.example" } })).headers.get("access-control-allow-origin"), "https://good.example");
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: "{" })).status, 400);
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: "[]" })).status, 400);
    assert.equal((await s.ask("POST", "/api/practice", { token, raw: `{"a":"${"x".repeat(9000)}"}` })).status, 413);
    assert.equal((await s.ask("POST", "/api/practice", { token, headers: { "Content-Type": "text/plain" } })).status, 415);
    assert.equal((await s.ask("POST", "/api/wallet/demo", { token, body: { amount: 50 } })).status, 404, "nobody can add credits");
    assert.deepEqual(s.store.audit(), []);
  });
  test("two people play a whole evaluation", async (t) => {
    const markets = fakeMarkets(Date.now()), s = await online({ markets, timing: { seconds: 3, lead: 300 } });
    const moving = setInterval(() => markets.nas.step(Date.now()), 200);
    t.after(() => { clearInterval(moving); return s.stop(); });
    const people = await Promise.all(["Teshi", "Kanin"].map(async (name) => (await s.ask("POST", "/api/account", { body: { name, password: "correct horse" } })).body));
    const pages = await Promise.all(people.map((p) => s.listen(p.token)));
    await Promise.all(people.map((p) => s.ask("POST", "/api/wait", { token: p.token, body: { fee: 20 } })));
    await Promise.all(pages.map((p) => p.until("scores")));
    // Five orders at the same moment are all counted, once each.
    const orders = await Promise.all(Array.from({ length: 5 }, () => s.ask("POST", "/api/match/order", { token: people[0].token, body: { side: 1, quantity: 1 } })));
    assert.deepEqual(orders.map((o) => o.body.position).sort(), [1, 2, 3, 4, 5]);
    const results = await Promise.all(pages.map((p) => p.until("result")));
    const prices = pages.map((p) => p.heard.filter((m) => m.t === "price"));
    assert.ok(prices[0].length > 8);
    assert.deepEqual(prices[0], prices[1]);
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
