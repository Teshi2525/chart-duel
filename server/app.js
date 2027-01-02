// The web addresses, limits and live connections. main.js runs this on an
// ordinary computer, and cloudflare/worker.js on Cloudflare. Both hand it
// standard Request objects and send on the Response it gives back.
//
// Pages ask for things with ordinary requests, and keep one long answer open at
// /api/stream, where prices and results arrive as they happen, one per line.
import { Access } from "./access.js";
import { Accounts, nameKey } from "./accounts.js";
import { Arena } from "./arena.js";
import { Cash } from "./cash.js";
import { OPEN, Problem } from "./rules.js";

const MINUTE = 60000;
const HEARS = "POST /api/request-network"; // where Request Network sends its messages
// Paying, and agreeing to. Only from the countries in launch.js, with real money.
const PAYING = new Set(["POST /api/cash/agree", "POST /api/cash/deposit"]);
// Everything that leads to an evaluation. Refused while they're closed (OPEN in js/pass.js).
const EVALUATING = new Set(["practice", "wait", "agree", "rooms", "rooms/join", "rooms/again", "rooms/start"].map((name) => `POST /api/${name}`));

// Counts what each visitor does, and refuses when it's too much.
class Limits {
  counts = new Map();
  check(key, most, time) {
    const now = Date.now();
    if (this.counts.size > 50000) for (const [k, c] of this.counts) if (c.until < now) this.counts.delete(k);
    let count = this.counts.get(key);
    if (!count || count.until < now) this.counts.set(key, count = { n: 0, until: now + time });
    if (++count.n > most) throw new Problem("Too many tries. Wait a little and try again.", 429);
  }
  clear(key) { this.counts.delete(key); }
}

// One home connection has billions of IPv6 addresses, so those count by their first half.
const network = (address) => (address.startsWith("::ffff:") ? address.slice(7) : address.includes(":") ? address.split(":").slice(0, 4).join(":") : address);

async function readText(request, most = 4096) {
  let text = "";
  if (request.body) {
    const decoder = new TextDecoder();
    for await (const part of request.body) {
      text += decoder.decode(part, { stream: true });
      if (text.length > most) throw new Problem("That's too much at once.", 413);
    }
  }
  return text;
}
async function readBody(request) {
  if (!/^application\/json\b/.test(request.headers.get("content-type") ?? "")) throw new Problem("Send JSON.", 415);
  const text = await readText(request);
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* told below */ }
  throw new Problem("That isn't valid JSON.");
}

// store: from store.js. markets and now: the live prices and their clock.
// origins: other websites that may use it. cash: settings for cash.js. open: only
// given by tests, which try evaluations whether or not the site has them open.
export function makeApp({ store, markets, now, origins = [], timing = {}, cash: cashSettings = {}, open: opened = OPEN }) {
  // With wrong settings that section stays off, and everything else still works.
  let cash;
  try { cash = new Cash(store, cashSettings); } catch (error) { console.error(`The private section is off: ${error.message}`); cash = new Cash(store); }
  const accounts = new Accounts(store, cash, opened), limits = new Limits(), access = new Access(store);
  const arena = new Arena(store, { markets, now, cash, ...timing });
  const cut = store.refundCutOff();
  if (cut) console.log(`Gave back the fees from ${cut} evaluation(s) that were cut off.`);

  // Guesses are counted before the password is checked, so sending many at once doesn't help.
  const guess = (address, name) => {
    const key = `guess ${address} ${nameKey(String(name).slice(0, 40))}`;
    limits.check(`guesses ${address}`, 40, 15 * MINUTE);
    limits.check(key, 10, 15 * MINUTE);
    return () => limits.clear(key);
  };

  // Anyone can use these. Each gets { body, address }.
  const open = {
    "GET /api/health": () => ({ ok: true, prices: Object.values(arena.markets).every((m) => m.ok(arena.now())) }),
    "GET /api/leaderboard": ({ token }) => accounts.leaderboard(token ? accounts.who(token) : null),
    "POST /api/account": ({ body, address }) => { limits.check(`new ${address}`, 10, 60 * MINUTE); return accounts.create(body); },
    "POST /api/login": async ({ body, address }) => { const fine = guess(address, body.name); const result = await accounts.logIn(body); fine(); return result; },
    "POST /api/recover": async ({ body, address }) => { const fine = guess(address, body.name); const result = await accounts.recover(body); fine(); return result; },
    // A tester's way into a country the site is closed in. It's one of the checkout's codes.
    "POST /api/access": async ({ body, address }) => {
      limits.check(`code ${address}`, 10, 15 * MINUTE);
      const who = cash.check(body.code);
      // In the owners' real-money copy, the code opens their account as well.
      const answer = cash.mode === "own" ? await accounts.developer(body.code) : { ok: true };
      return Response.json(answer, { headers: { "Set-Cookie": access.let(who) } });
    },
  };
  // These need someone logged in. Each gets { user, token, body, address, url }.
  const trade = (work) => ({ user, body }) => arena.ask(user, (player) => work(player, body));
  // The same, for anything that asks for the account's own password.
  const withPassword = (work) => async ({ user, body, address }) => {
    const fine = guess(address, `#${user}`);
    await accounts.confirm(user, body);
    fine();
    return work(user, body);
  };
  const closed = {
    "GET /api/account": ({ user }) => accounts.show(user),
    "POST /api/logout": ({ token }) => { accounts.logOut(token); return { ok: true }; },
    "POST /api/password": withPassword((user, body) => { accounts.permanent(user); return accounts.setPassword(user, body.next); }),
    "POST /api/account/delete": withPassword((user) => {
      accounts.permanent(user);
      if (arena.places.has(user)) throw new Problem("Finish or leave your evaluation first.", 409);
      cash.canClose(user);
      return accounts.remove(user);
    }),
    "POST /api/name": ({ user, body }) => accounts.rename(user, body),
    "POST /api/hide": ({ user, body }) => accounts.hide(user, body),
    "POST /api/badges": ({ user, body }) => accounts.badges(user, body),
    "GET /api/wallet": ({ user }) => accounts.wallet(user),
    "GET /api/history": ({ user }) => accounts.history(user),
    "GET /api/cash": async ({ user, country }) => { await cash.lookFor(user); return ({ ...cash.show(user), serves: cash.serves(country), open: cash.brief(user).agreed ? arena.openSeats(user) : [] }); },
    "POST /api/cash/unlock": ({ user, body, address }) => {
      limits.check(`code ${address}`, 10, 15 * MINUTE);
      limits.check(`code #${user}`, 10, 15 * MINUTE);
      return cash.unlock(user, body);
    },
    "POST /api/cash/agree": ({ user, body }) => cash.agree(user, body),
    "POST /api/cash/deposit": ({ user, body, url }) => { limits.check(`pay #${user}`, 20, 60 * MINUTE); return cash.deposit(user, body, url.protocol === "https:" ? `${url.origin}/${cash.customers ? "wallet" : "checkout"}.html` : null); },
    "POST /api/cash/cancel": ({ user, body }) => cash.cancel(user, body),
    "POST /api/cash/withdraw": withPassword((user, body) => cash.withdraw(user, body)),
    "GET /api/cash/books": ({ user }) => cash.books(user),
    "POST /api/cash/fill": ({ user, body }) => cash.fill(user, body),
    "POST /api/cash/pay": ({ user, body }) => cash.payOut(user, body),
    "POST /api/cash/refuse": ({ user, body }) => cash.refuse(user, body),
    "POST /api/practice": ({ user, body }) => arena.practice(user, body),
    "POST /api/wait": ({ user, body }) => arena.wait(user, body),
    "POST /api/agree": ({ user, body }) => arena.agree(user, body),
    "POST /api/rooms": ({ user, body }) => arena.openRoom(user, body),
    "GET /api/rooms": ({ url }) => arena.showRoom(arena.findRoom(url.searchParams.get("code"))),
    "POST /api/rooms/join": ({ user, body }) => arena.joinRoom(user, body),
    "POST /api/rooms/again": ({ user }) => arena.again(user),
    "POST /api/rooms/start": ({ user }) => arena.startRoom(user),
    "POST /api/leave": ({ user }) => { arena.leave(user); return { ok: true }; },
    "POST /api/match/order": trade((player, body) => player.order(body.side, body.quantity)),
    "POST /api/match/levels": trade((player, body) => player.setLevels(body)),
    "POST /api/match/end": ({ user }) => arena.askLater(user, "askToEnd"),
    "POST /api/match/accept": ({ user }) => arena.askLater(user, "accept"),
  };

  const streams = new Set(); // what closes each one
  function stream({ user, token }, headers) {
    const words = new TextEncoder();
    let end = () => {};
    const body = new ReadableStream({
      start(page) {
        let beat = 0, close = () => {};
        end = () => {
          if (!streams.delete(end)) return;
          clearInterval(beat);
          close();
          try { page.close(); } catch { /* the page has gone */ }
        };
        streams.add(end);
        const send = (message) => {
          // A page that has stopped reading is dropped. It can connect again.
          if (!streams.has(end)) return;
          if (page.desiredSize <= 0) { end(); return; }
          page.enqueue(words.encode(`${JSON.stringify(message)}\n`));
        };
        try { close = arena.connect(user, send); } catch (error) { streams.delete(end); throw error; }
        // Shows the connection is alive, and ends it soon after someone logs out.
        beat = setInterval(() => { try { accounts.who(token); send({ t: "here", now: arena.now() }); } catch { end(); } }, 15000);
      },
      cancel() { end(); },
    }, new ByteLengthQueuingStrategy({ highWaterMark: 4_000_000 }));
    return new Response(body, { headers: { ...headers, "Content-Type": "application/x-ndjson", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
  }

  async function answer(request, from, country, headers) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "600" } });
    const address = network(from);
    limits.check(`any ${address}`, 1200, MINUTE);
    const url = new URL(request.url), route = `${request.method} ${url.pathname}`;
    const asked = { address, url, country, token: request.headers.get("authorization")?.match(/^Bearer ([\w-]{43})$/)?.[1] };
    let work = Object.hasOwn(open, route) ? open[route] : null;
    if (!work && route !== HEARS) {
      if (route !== "GET /api/stream" && !Object.hasOwn(closed, route)) throw new Problem("There's nothing here.", 404);
      asked.user = accounts.who(asked.token);
      limits.check(`user ${asked.user}`, 600, MINUTE);
      if (route === "GET /api/stream") {
        const places = arena.pages.get(asked.user)?.size ?? 0;
        if (places >= 5) throw new Problem("DualTrading is open in too many tabs.", 429);
        return stream(asked, headers);
      }
      if (!opened && EVALUATING.has(route)) throw new Problem("Evaluations aren't open yet.", 403);
      if ((PAYING.has(route) || EVALUATING.has(route)) && !cash.serves(country)) throw new Problem("Paid evaluations aren't available in your country yet.", 451);
      work = closed[route];
    }
    // Signed on the exact text, so that one is kept as it came.
    if (route === HEARS) return Response.json(await cash.hear(await readText(request, 20000), request.headers.get("x-request-network-signature")), { headers });
    if (request.method === "POST") asked.body = await readBody(request);
    const result = await work(asked);
    if (!(result instanceof Response)) return Response.json(result, { headers });
    for (const [name, value] of Object.entries(headers)) result.headers.set(name, value);
    return result;
  }

  return {
    store, arena, accounts, cash, access,
    // Whether anyone is here or anything is running.
    get busy() { return streams.size > 0 || arena.matches.size > 0; },
    step() { arena.step(); cash.step(); },
    // from: the internet address it came from, for the limits. country: two letters,
    // if the host knows. Never take it from the visitor.
    async handle(request, from, country = null) {
      const headers = { "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", Vary: "Origin" }, origin = request.headers.get("origin");
      if (origins.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
      try { return await answer(request, from, country, headers); } catch (error) {
        const ours = !(error instanceof Problem);
        if (ours) console.error(error);
        return Response.json({ error: ours ? "Something went wrong on our side." : error.message }, { status: ours ? 500 : error.status, headers });
      }
    },
    closeStreams() { for (const end of [...streams]) end(); },
  };
}
