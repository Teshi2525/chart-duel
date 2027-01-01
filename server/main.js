// The DualTrading server. Run it with: node server/main.js
//
// Pages ask for things with ordinary requests, and keep one long answer open at
// /api/stream, where prices and results arrive as they happen, one per line.
import { createServer } from "node:http";
import { pathToFileURL, fileURLToPath } from "node:url";
import { Accounts, nameKey } from "./accounts.js";
import { Arena } from "./arena.js";
import { Live, Problem } from "./rules.js";
import { Store } from "./store.js";

const MINUTE = 60000;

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

async function readBody(request) {
  if (!/^application\/json\b/.test(request.headers["content-type"] ?? "")) throw new Problem("Send JSON.", 415);
  let text = "";
  request.setEncoding("utf8");
  for await (const part of request) {
    text += part;
    if (text.length > 4096) throw new Problem("That's too much at once.", 413);
  }
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch { /* told below */ }
  throw new Problem("That isn't valid JSON.");
}

export function start({ port = 8787, host = "127.0.0.1", file = fileURLToPath(new URL("data/dualtrading.db", import.meta.url)), origins = [], proxy = false, markets = null, timing = {} } = {}) {
  // markets is only given by tests. Otherwise prices are live.
  if (!markets) Live.start();
  const store = new Store(file), accounts = new Accounts(store), arena = new Arena(store, { markets: markets ?? Live.markets, ...(markets ? {} : { now: () => Live.now() }), ...timing }), limits = new Limits();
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
  };
  // These need someone logged in. Each gets { user, token, body, address, url }.
  const trade = (work) => ({ user, body }) => arena.act(user, (player) => work(player, body));
  const closed = {
    "GET /api/account": ({ user }) => accounts.show(user),
    "POST /api/logout": ({ token }) => { accounts.logOut(token); return { ok: true }; },
    "POST /api/password": async ({ user, body, address }) => { const fine = guess(address, `#${user}`); const result = await accounts.changePassword(user, body); fine(); return result; },
    "POST /api/account/delete": async ({ user, body, address }) => {
      if (arena.places.has(user)) throw new Problem("Finish or leave your evaluation first.", 409);
      const fine = guess(address, `#${user}`), result = await accounts.remove(user, body);
      fine();
      return result;
    },
    "POST /api/name": ({ user, body }) => accounts.rename(user, body),
    "POST /api/hide": ({ user, body }) => accounts.hide(user, body),
    "POST /api/badges": ({ user, body }) => accounts.badges(user, body),
    "GET /api/wallet": ({ user }) => accounts.wallet(user),
    "POST /api/wallet/demo": ({ user, body }) => accounts.addDemo(user, body),
    "GET /api/history": ({ user }) => accounts.history(user),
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
    "POST /api/match/end": ({ user }) => arena.askToEnd(user),
    "POST /api/match/accept": ({ user }) => arena.accept(user),
  };

  const streams = new Set();
  function stream({ user, token }, response) {
    response.writeHead(200, { "Content-Type": "application/x-ndjson", "X-Accel-Buffering": "no" });
    const send = (message) => {
      // A page that has stopped reading is dropped. It can connect again.
      if (response.writableLength > 4_000_000) response.destroy();
      else response.write(`${JSON.stringify(message)}\n`);
    };
    let close;
    try { close = arena.connect(user, send); } catch (error) { response.end(); throw error; }
    streams.add(response);
    // Shows the connection is alive, and ends it soon after someone logs out.
    const beat = setInterval(() => {
      try { accounts.who(token); send({ t: "here", now: arena.now() }); } catch { response.destroy(); }
    }, 15000);
    response.on("close", () => { clearInterval(beat); streams.delete(response); close(); });
  }

  async function answer(request, response) {
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Cache-Control", "no-store");
    response.setHeader("Vary", "Origin");
    const { origin } = request.headers;
    if (origins.includes(origin)) response.setHeader("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      response.writeHead(204, { "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "600" }).end();
      return;
    }
    // Only behind a proxy of our own can this header be believed, and then only its last part.
    const address = network((proxy && request.headers["x-forwarded-for"]?.split(",").at(-1).trim()) || request.socket.remoteAddress);
    limits.check(`any ${address}`, 1200, MINUTE);
    const url = new URL(request.url, "http://server"), route = `${request.method} ${url.pathname}`;
    const asked = { address, url, token: request.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1] };
    let work = Object.hasOwn(open, route) ? open[route] : null;
    if (!work) {
      if (route !== "GET /api/stream" && !Object.hasOwn(closed, route)) throw new Problem("There's nothing here.", 404);
      asked.user = accounts.who(asked.token);
      limits.check(`user ${asked.user}`, 600, MINUTE);
      if (route === "GET /api/stream") { stream(asked, response); return; }
      work = closed[route];
    }
    if (request.method === "POST") asked.body = await readBody(request);
    const result = JSON.stringify(await work(asked));
    response.writeHead(200, { "Content-Type": "application/json" }).end(result);
  }

  const server = createServer({ requestTimeout: 15000 }, (request, response) => {
    answer(request, response).catch((error) => {
      if (!(error instanceof Problem)) console.error(error);
      if (response.headersSent) { response.end(); return; }
      const ours = !(error instanceof Problem);
      response.writeHead(ours ? 500 : error.status, { "Content-Type": "application/json", ...(error.status === 413 ? { Connection: "close" } : {}) })
        .end(JSON.stringify({ error: ours ? "Something went wrong on our side." : error.message }));
    });
  });
  const clock = setInterval(() => arena.step(), 100);
  const stop = () => new Promise((done) => {
    clearInterval(clock);
    if (!markets) Live.stop();
    for (const response of streams) response.destroy();
    server.close(() => { store.close(); done(); });
    server.closeAllConnections();
  });
  return new Promise((done, fail) => server.once("error", fail).listen(port, host, () => done({ server, store, arena, stop, port: server.address().port })));
}

// Started from the command line, and not by a test.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { PORT, HOST, DATABASE, ORIGINS, TRUST_PROXY } = process.env;
  const running = await start({
    port: Number(PORT) || 8787, host: HOST || "127.0.0.1", file: DATABASE || undefined, proxy: TRUST_PROXY === "1",
    origins: (ORIGINS || "https://teshi2525.github.io,http://localhost:8124,http://127.0.0.1:8124").split(",").map((o) => o.trim()),
  });
  console.log(`DualTrading server on port ${running.port}`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => running.stop().then(() => process.exit(0)));
}
