// The DualTrading server on Cloudflare. It gives out the website's files too, so
// the site and the server share one address.
//
// Everything runs in one Durable Object: a small always-in-one-place program with
// its own database. Two copies would not see each other's traders.
import { DurableObject } from "cloudflare:workers";
import { makeApp } from "../app.js";
import { Live } from "../rules.js";
import { Store } from "../store.js";

const WAKE = 30000; // Cloudflare puts a quiet program to sleep after a minute or two
const LINGER = 60000; // how long to keep the prices coming after everyone has gone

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
    const { ORIGINS = "", CASH_MODE, CASH_CODE, OWNER_CODE } = env;
    this.app = makeApp({
      store: new Store(database(ctx.storage)), markets: Live.markets, now: () => Live.now(),
      origins: ORIGINS.split(",").map((o) => o.trim()).filter(Boolean),
      cash: { mode: CASH_MODE, code: CASH_CODE, ownerCode: OWNER_CODE },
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
  async fetch(request) {
    await this.wake();
    return this.app.handle(request, request.headers.get("CF-Connecting-IP") ?? "unknown");
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") { url.pathname = "/index.html"; return env.ASSETS.fetch(new Request(url, request)); }
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    return env.SERVER.get(env.SERVER.idFromName("main")).fetch(request);
  },
};
