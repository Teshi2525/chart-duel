// Run with: node --test server/test.js
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { Access, BLOCKED, cookieFrom, shut } from "./access.js";
import { Accounts } from "./accounts.js";
import { Arena } from "./arena.js";
import { CASH, Cash } from "./cash.js";
import { openFile } from "./file.js";
import { start } from "./main.js";
import { Match } from "./match.js";
import * as moonpay from "./moonpay.js";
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
  const CODES = { mode: "test", code: "come on in", ownerCode: "the owner's own" };
  // An arena with the section switched on, and everyone inside with $50 in it.
  // fund: what the owner has put in to pay rewards from.
  function inside(people = 2, each = 50, fund = 1000) {
    const s = setUp(people), cash = s.arena.cash = new Cash(s.store, CODES);
    for (const user of s.users) {
      cash.unlock(user, { code: CODES.code });
      cash.agree(user, { adult: true, rules: true });
      if (each) cash.pretend(user, { id: cash.deposit(user, { amount: each, coin: "BTC" }).payments[0].id });
    }
    const books = () => { cash.unlock(s.users[0], { code: CODES.ownerCode }); return cash.books(s.users[0]); };
    if (fund) { books(); cash.fill(s.users[0], { amount: fund }); }
    return { ...s, cash, books, held: (user) => s.store.balance(user, "cash") / 100 };
  }
  test("there is no real money, and no way to switch it on", () => {
    const { store } = setUp(0);
    for (const mode of ["real", "live", "on", "TEST"]) assert.throws(() => new Cash(store, { mode }), /off or test/);
    assert.throws(() => new Cash(store, { mode: "test", code: "short" }), /8 characters/);
    assert.throws(() => new Cash(store, { mode: "test", code: "the same one", ownerCode: "the same one" }), /different/);
    assert.equal(new Cash(store).mode, "off");
  });
  test("with wrong settings only this section is off", async (t) => {
    const told = t.mock.method(console, "error", () => {}), s = await online({ cash: { ...CODES, mode: "real" } });
    t.after(s.stop);
    const { body: { token } } = await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } });
    assert.equal((await s.ask("POST", "/api/cash/unlock", { token, body: { code: CODES.ownerCode } })).status, 403);
    assert.match(told.mock.calls[0].arguments[0], /off or test/);
  });
  test("is closed without the code, the rules, or when switched off", () => {
    const { store, users: [a], arena } = setUp(1), cash = arena.cash = new Cash(store, CODES);
    refuses(() => cash.deposit(a, { amount: 10, coin: "BTC" }), /private/);
    refuses(() => cash.agree(a, { adult: true, rules: true }), /private/);
    for (const code of ["wrong", "", "come on i"]) refuses(() => cash.unlock(a, { code }), /isn't right/);
    for (const code of [null, 5, undefined, {}]) refuses(() => cash.unlock(a, { code }), /Enter the code/);
    refuses(() => new Cash(store, { mode: "test" }).unlock(a, { code: "" }), /isn't right/); // no code set: nobody gets in
    assert.deepEqual(cash.show(a), { mode: "test", inside: false });
    cash.unlock(a, { code: ` ${CODES.code} ` });
    refuses(() => cash.deposit(a, { amount: 10, coin: "BTC" }), /rules/);
    refuses(() => cash.agree(a, { adult: true }), /both/);
    refuses(() => arena.wait(a, { fee: 5, money: "cash" }), /rules/);
    cash.agree(a, { adult: true, rules: true });
    assert.equal(cash.show(a).owner, false);
    refuses(() => cash.books(a), /owner/);
    refuses(() => cash.decide(a, { id: 1, sent: true }), /owner/);
    cash.mode = "off";
    refuses(() => cash.deposit(a, { amount: 10, coin: "BTC" }), /switched off/);
    refuses(() => cash.unlock(a, { code: CODES.code }), /switched off/);
  });
  test("adding money: nothing counts until it's paid, and only once", () => {
    const { cash, users: [a, b], held, store } = inside(2, 0);
    for (const amount of [0, 4.99, -5, 5.001, "10", NaN, Infinity, null, 1e20]) assert.throws(() => cash.deposit(a, { amount, coin: "BTC" }), undefined, String(amount));
    refuses(() => cash.deposit(a, { amount: 10, coin: "DOGE" }), /coins/);
    const { id } = cash.deposit(a, { amount: 12.34, coin: "SOL" }).payments[0];
    assert.equal(held(a), 0);
    refuses(() => cash.pretend(b, { id }), /isn't waiting/);
    refuses(() => cash.cancel(b, { id }), /isn't waiting/);
    assert.equal(cash.pretend(a, { id }).balance, 12.34);
    refuses(() => cash.pretend(a, { id }), /isn't waiting/);
    refuses(() => cash.cancel(a, { id }), /isn't waiting/);
    refuses(() => cash.deposit(a, { amount: 87.67, coin: "BTC" }), /\$87.66 more today/);
    const other = cash.deposit(a, { amount: 87.66, coin: "BTC" }).payments[0];
    refuses(() => cash.deposit(a, { amount: 5, coin: "BTC" }), /limit/);
    assert.equal(cash.cancel(a, { id: other.id }).left, 87.66);
    assert.equal(store.balance(a), 1000_00, "demo credits don't change");
    assert.deepEqual(store.audit(), []);
  });
  test("taking money out: it leaves at once, and comes back if refused", () => {
    const { cash, users: [a, b], held, books, store } = inside();
    refuses(() => cash.withdraw(b, { amount: 50.01, coin: "BTC" }), /enough/);
    assert.equal(cash.show(b).payments.length, 0, "a refused one leaves nothing behind");
    assert.equal(cash.withdraw(b, { amount: 30, coin: "ETH" }).balance, 20);
    refuses(() => cash.canClose(b), /withdrawal waiting/);
    const { requests: [asked], leaving, off } = books();
    assert.deepEqual([asked.amount, asked.coin, leaving, off], [30, "ETH", 30, 0]);
    refuses(() => cash.decide(a, { id: asked.id, sent: "yes" }), /Say whether/);
    assert.equal(cash.decide(a, { id: asked.id, sent: false }).leaving, 0);
    assert.equal(held(b), 50);
    refuses(() => cash.decide(a, { id: asked.id, sent: true }), /isn't waiting/);
    cash.withdraw(b, { amount: 50, coin: "BTC" });
    const after = cash.decide(a, { id: books().requests[0].id, sent: true });
    assert.deepEqual([after.out, after.balances, after.off, after.wrong], [50, 50, 0, 0]);
    assert.deepEqual(store.audit(), []);
  });
  test("an evaluation uses test money only, and every cent is accounted for", () => {
    const { arena, cash, users: [a, b], held, finish, books, last, store, money } = inside();
    refuses(() => arena.wait(a, { most: 150, least: 150, money: "cash" }), /up to \$100/);
    refuses(() => arena.wait(a, { fee: 100, money: "cash" }), /enough test money/);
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
  test("an evaluation can't start until its reward is set aside", () => {
    const { arena, cash, users: [a, b], held, finish, books, store } = inside(2, 50, 0);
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
  test("if the fund runs out while people wait, nobody is charged", () => {
    const { arena, cash, users, held, books } = inside(4, 50, 40), [a, b, c, d] = users;
    arena.wait(a, { fee: 20, money: "cash" });
    arena.wait(b, { fee: 20, money: "cash", market: "btc" });
    arena.wait(c, { fee: 20, money: "cash" }); // takes the $40
    refuses(() => arena.wait(d, { fee: 20, money: "cash", market: "btc" }), /can't be set aside/);
    assert.deepEqual([held(b), held(d)], [50, 50]);
    refuses(() => arena.start({ mode: "people", fee: 20, size: 2, market: "btc", money: "cash", users: [b, d] }), /Nobody was charged/);
    assert.deepEqual([held(b), held(d), books().aside, books().off], [50, 50, 40, 0]);
  });
  test("only the owner can fill the fund, with a sensible amount", () => {
    const { cash, users: [a, b], books } = inside();
    refuses(() => cash.fill(b, { amount: 50 }), /owner/);
    for (const amount of [0, -5, 4.99, "50", null, NaN, 10000.01]) assert.throws(() => cash.fill(a, { amount }), { name: "Error", message: /amount|at a time/ });
    assert.equal(books().filled, 1000);
  });
  test("evaluations from before the fund still add up", () => {
    const { arena, users: [a, b], finish, books, store } = inside();
    for (const user of [a, b]) arena.wait(user, { fee: 20, money: "cash" });
    finish(arena.places.get(a).match, { [a]: [150, 3], [b]: [10, 3] });
    store.run("DROP TRIGGER keep_whole_fund");
    store.run("DELETE FROM fund");
    for (let i = 0; i < 2; i++) new Store(store.db);
    assert.deepEqual([books().filled, books().fund, books().rewards, books().off], [38, 0, 38, 0]);
  });
  test("demo credits and test money are never matched with each other", () => {
    const { arena, users: [a, b, c] } = inside(3);
    arena.wait(a, { fee: 20, money: "cash" });
    arena.wait(b, { fee: 20 });
    assert.deepEqual([a, b].map((u) => arena.where(u).kind), ["wait", "wait"]);
    arena.wait(c, { fee: 20, money: "cash" });
    assert.deepEqual([a, b, c].map((u) => arena.where(u).kind), ["match", "wait", "match"]);
  });
  test("a match that's called off gives the test money back", (t) => {
    t.mock.method(console, "error", () => {});
    const { arena, users: [a, b], held, books, store } = inside();
    for (const user of [a, b]) arena.wait(user, { fee: 50, money: "cash" });
    assert.equal(held(a), 0);
    arena.fail(arena.places.get(a).match, new Error("test"));
    assert.deepEqual([held(a), held(b), books().off, books().held], [50, 50, 0, 0]);
    assert.deepEqual(store.audit(), []);
  });
  test("MoonPay rehearsal: a deposit counts once, less their fee", () => {
    const { cash, users: [a, b], held, books, store } = inside(2, 0);
    const { heard, balance } = cash.rehearse(a, { amount: 20, coin: "SOL", happens: "arrives" });
    assert.deepEqual([heard, balance, held(b)], [[{ did: "added", amount: 19.6 }], 19.6, 0]);
    assert.deepEqual(cash.rehearse(a, { amount: 10, coin: "BTC", happens: "twice" }).heard, [{ did: "added", amount: 9.8 }, { did: "repeat" }]);
    for (const [happens, did] of [["fake", "refused"], ["small", "small"], ["review", "review"]]) assert.deepEqual(cash.rehearse(a, { amount: 20, coin: "ETH", happens }).heard, [{ did }]);
    assert.deepEqual([held(a), books().added, books().off], [29.4, 29.4, 0]);
    for (const happens of ["toString", "", null, 5, ["arrives"]]) refuses(() => cash.rehearse(a, { amount: 20, coin: "BTC", happens }), /should happen/);
    refuses(() => cash.rehearse(a, { amount: 70.61, coin: "BTC", happens: "arrives" }), /70.6 more today/);
    refuses(() => cash.rehearse(a, { amount: 1, coin: "BTC", happens: "arrives" }), /smallest/);
    assert.deepEqual(store.audit(), []);
  });
  test("MoonPay rehearsal: messages that are changed, unsigned or make no sense add nothing", () => {
    const { cash, users: [a, b], held, store } = inside(2, 0), event = "DEPOSIT_TX_CONFIRMED";
    const real = moonpay.pretend(event, { user: a, cents: 2000, coin: "SOL" }, cash.secret), before = JSON.parse(real.text);
    assert.equal(cash.hear(real.text.replace(`user-${a}`, `user-${b}`), real.signature).did, "refused");
    for (const signature of [undefined, null, "", "0".repeat(64), real.signature.slice(1), real.signature.toUpperCase(), `${real.signature}00`]) assert.equal(cash.hear(real.text, signature).did, "refused", String(signature));
    assert.equal(moonpay.genuine(real.text, moonpay.sign(real.text, ""), ""), false, "no secret means nothing is genuine");
    // Signed properly, but not something to act on.
    const say = (changes) => { const text = typeof changes === "string" ? changes : JSON.stringify({ ...before, ...changes }); return cash.hear(text, moonpay.sign(text, cash.secret)).did; };
    for (const amount of ["-5", "1e9", "", "0", "9999", 19600000, null, "9".repeat(16)]) assert.equal(say({ amount }), "refused", String(amount));
    for (const customerId of ["user-0", "user--1", "user-1 OR 1", "1", null, {}]) assert.equal(say({ customerId }), "refused", String(customerId));
    for (const change of [{ symbol: "SOL" }, { decimals: 2 }, { mintAddress: "a fake USDC" }]) assert.equal(say({ currency: { ...before.currency, ...change } }), "refused");
    assert.equal(say({ transactionObject: { meta: { transactionStatus: "FAILED" } } }), "refused");
    for (const txIdempotencyKey of ["", null, "x".repeat(201)]) assert.equal(say({ txIdempotencyKey }), "refused");
    for (const text of ["", "{", "null", "[]"]) assert.notEqual(say(text), "added", text);
    for (const other of ["DEPOSIT_TX_SUBMITTED", "DEPOSIT_TX_ENRICHED", "constructor", "toString"]) assert.notEqual(say({ event: other }), "added", other);
    assert.equal(say({ customerId: "user-99999" }), "unknown");
    assert.deepEqual([held(a), held(b), store.all("SELECT * FROM payments").length], [0, 0, 0]);
    // The real one still works after all that, and a part of a cent is left out.
    assert.equal(cash.hear(real.text, real.signature).did, "added");
    assert.equal(say({ txIdempotencyKey: "another", amount: "5019999" }), "added");
    assert.equal(held(a), 24.61);
    cash.mode = "off";
    refuses(() => cash.hear(real.text, real.signature), /Only test money/);
  });
  test("MoonPay isn't connected to anything", async (t) => {
    const s = await online({ cash: CODES }), token = (await s.ask("POST", "/api/account", { body: { name: "Teshi", password: "correct horse" } })).body.token;
    t.after(s.stop);
    for (const path of ["/api/moonpay", "/api/cash/hear", "/api/webhook"]) assert.equal((await s.ask("POST", path, { token })).status, 404, path);
    assert.equal((await s.ask("POST", "/api/cash/rehearse", { token, body: { amount: 20, coin: "BTC", happens: "arrives" } })).status, 403);
    for (const file of ["moonpay.js", "cash.js"]) assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), "utf8"), /fetch\(|WebSocket|process\.env/, file);
  });
  test("over the internet: the codes, the password and the limits", async (t) => {
    const s = await online({ cash: CODES });
    t.after(s.stop);
    const people = [];
    for (const name of ["Teshi", "Kanin"]) people.push((await s.ask("POST", "/api/account", { body: { name, password: "correct horse" } })).body.token);
    const [a, b] = people, post = (token, path, body = {}) => s.ask("POST", `/api/cash/${path}`, { token, body });
    assert.equal((await s.ask("GET", "/api/cash")).status, 401);
    assert.equal((await post(a, "deposit", { amount: 10, coin: "BTC" })).status, 403);
    assert.equal((await post(a, "unlock", { code: CODES.ownerCode })).body.owner, true);
    await post(a, "agree", { adult: true, rules: true });
    const { body } = await post(a, "deposit", { amount: 10, coin: "BTC" });
    assert.equal((await post(a, "pretend", { id: body.payments[0].id })).body.balance, 10);
    assert.equal((await post(a, "withdraw", { amount: 10, coin: "BTC", password: "nope" })).status, 403);
    assert.equal((await post(a, "withdraw", { amount: 10, coin: "BTC", password: "correct horse" })).body.balance, 0);
    assert.equal((await s.ask("POST", "/api/account/delete", { token: a, body: { password: "correct horse" } })).status, 409);
    assert.equal((await s.ask("GET", "/api/cash/books", { token: a })).body.leaving, 10);
    assert.equal((await s.ask("GET", "/api/cash/books", { token: b })).status, 403);
    const tries = [];
    for (let i = 0; i < 11; i++) tries.push((await post(b, "unlock", { code: "guess" })).status);
    assert.deepEqual([tries.slice(0, 9).every((n) => n === 403), tries.at(-1)], [true, 429]);
    for (const secret of [CODES.code, CODES.ownerCode]) assert.ok(!JSON.stringify(s.store.all("SELECT * FROM users")).includes(secret));
    assert.equal(CASH.DAILY, 100_00);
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
    for (const path of ["/", "/index.html", "/play.html", "/api/account", "/api/stream", "/api/cash/unlock"]) assert.equal(shut("MY", path), true, path);
    for (const path of ["/terms.html", "/privacy.html", "/cookies.html", "/blocked.html", "/api/access"]) assert.equal(shut("MY", path), false, path);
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
