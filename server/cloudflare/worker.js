// The DualTrading server on Cloudflare. It gives out the website's files too, so
// the site and the server share one address.
//
// Everything runs in one Durable Object: a small always-in-one-place program with
// its own database. Two copies would not see each other's traders.
import { DurableObject } from "cloudflare:workers";
import { PRIVATE, cookieFrom, shut } from "../access.js";
import { makeApp } from "../app.js";
import { Live } from "../rules.js";
import { Store } from "../store.js";

const WAKE = 30000; // Cloudflare puts a quiet program to sleep after a minute or two
const LINGER = 60000; // how long to keep the prices coming after everyone has gone

const COUNTRY = "X-Visitor-Country";

// The same five functions as ../file.js.
const database = (storage) => {
  const { sql } = storage;
  return {
    script: (text) => { sql.exec(text); },
    all: (text, values) => sql.exec(text, ...values).toArray(),
    run(text, values) {
      sql.exec(text, ...values).toArray();
      return sql.exec("SELECT changes() AS changes, last_insert_rowid() AS lastInsertRowid").one();
    },
    together: (work) => storage.transactionSync(work),
    close() {},
  };
};

export class Server extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const { ORIGINS = "", CASH_MODE, CASH_CODE, OWNER_CODE, RN_CLIENT_ID, RN_DESTINATION, RN_WEBHOOK_SECRET } = env;
    this.app = makeApp({
      store: new Store(database(ctx.storage)), markets: Live.markets, now: () => Live.now(),
      origins: ORIGINS.split(",").map((o) => o.trim()).filter(Boolean),
      cash: { mode: CASH_MODE, door: env.REVIEW === "yes", code: CASH_CODE, ownerCode: OWNER_CODE, request: { clientId: RN_CLIENT_ID, destination: RN_DESTINATION, secret: RN_WEBHOOK_SECRET } },
    });
  }
  // Starts the prices and the clock, and keeps them going while they're needed.
  async wake() {
    this.used = Date.now();
    if (this.clock) return;
    Live.start();
    this.clock = setInterval(() => this.app.step(), 100);
    await this.ctx.storage.setAlarm(Date.now() + WAKE);
  }
  async alarm() {
    if (this.app.busy) await this.wake();
    if (this.clock && Date.now() - this.used < LINGER) { await this.ctx.storage.setAlarm(Date.now() + WAKE); return; }
    clearInterval(this.clock);
    this.clock = 0;
    Live.stop();
  }
  letIn(token) { return this.app.access.has(token); }
  async fetch(request) {
    await this.wake();
    return this.app.handle(request, request.headers.get("CF-Connecting-IP") ?? "unknown", request.headers.get(COUNTRY));
  }
}

// Asked once in a while for each tester, and not for every file.
const known = new Map();
async function tester(request, server) {
  const token = cookieFrom(request);
  if (!token) return false;
  if (known.get(token) > Date.now()) return true;
  if (!await server.letIn(token)) return false;
  if (known.size > 1000) known.clear();
  known.set(token, Date.now() + 5 * 60000);
  return true;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), server = env.SERVER.get(env.SERVER.idFromName(env.DO_NAME ?? "main"));
    // "yes" asks everyone for a code. "open" lets everyone in, from anywhere, and is
    // only for the copy with practice coins.
    const review = env.REVIEW === "yes", free = env.REVIEW === "open" && env.CASH_MODE === "review";
    if (!free && (review ? PRIVATE(url.pathname) : shut(request.cf?.country, url.pathname)) && !await tester(request, server)) {
      const headers = { "Cache-Control": "no-store" };
      if (url.pathname.startsWith("/api/")) return Response.json({ error: review ? "This copy is private." : "DualTrading isn't available in Malaysia for now." }, { status: review ? 403 : 451, headers });
      const page = await env.ASSETS.fetch(new Request(new URL("/blocked.html", url)));
      return new Response(page.body, { status: review ? 403 : 451, headers: { ...Object.fromEntries(page.headers), ...headers } });
    }
    if (url.pathname === "/") { url.pathname = "/index.html"; return env.ASSETS.fetch(new Request(url, request)); }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    // Written over whatever the visitor sent under that name.
    const asked = new Request(request);
    asked.headers.set(COUNTRY, request.cf?.country ?? "");
    return server.fetch(asked);
  },
};
