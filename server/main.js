// The DualTrading server on an ordinary computer: node server/main.js
// On Cloudflare, cloudflare/worker.js does this instead.
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pathToFileURL, fileURLToPath } from "node:url";
import { makeApp } from "./app.js";
import { openFile } from "./file.js";
import { Live } from "./rules.js";
import { Store } from "./store.js";

export function start({ port = 8787, host = "127.0.0.1", file = fileURLToPath(new URL("data/dualtrading.db", import.meta.url)), origins = [], proxy = false, markets = null, timing = {}, cash = {}, open } = {}) {
  // markets is only given by tests. Otherwise prices are live.
  if (!markets) Live.start();
  const store = new Store(openFile(file)), app = makeApp({ store, origins, timing, cash, open, markets: markets ?? Live.markets, now: markets ? Date.now : () => Live.now() });

  async function answer(incoming, outgoing) {
    // Only behind a proxy of our own can this header be believed, and then only its last part.
    const from = (proxy && incoming.headers["x-forwarded-for"]?.split(",").at(-1).trim()) || incoming.socket.remoteAddress;
    const body = ["GET", "HEAD"].includes(incoming.method) ? undefined : Readable.toWeb(incoming);
    const headers = Object.entries(incoming.headers).filter(([, value]) => typeof value === "string");
    const response = await app.handle(new Request(new URL(incoming.url, "http://server"), { method: incoming.method, headers, body, duplex: "half" }), from);
    outgoing.writeHead(response.status, { ...Object.fromEntries(response.headers), ...(response.status === 413 ? { Connection: "close" } : {}) });
    const reader = response.body?.getReader();
    outgoing.on("close", () => reader?.cancel().catch(() => {}));
    while (reader) {
      const { value, done } = await reader.read();
      if (done || outgoing.destroyed) break;
      if (!outgoing.write(value)) await new Promise((go) => { outgoing.once("drain", go); outgoing.once("close", go); });
    }
    outgoing.end();
  }

  const server = createServer({ requestTimeout: 15000 }, (incoming, outgoing) => { answer(incoming, outgoing).catch((error) => { console.error(error); outgoing.destroy(); }); });
  const clock = setInterval(() => app.step(), 100);
  const stop = () => new Promise((done) => {
    clearInterval(clock);
    if (!markets) Live.stop();
    app.closeStreams();
    server.close(() => { store.close(); done(); });
    server.closeAllConnections();
  });
  return new Promise((done, fail) => server.once("error", fail).listen(port, host, () => done({ server, app, store, arena: app.arena, cash: app.cash, stop, port: server.address().port })));
}

// Started from the command line, and not by a test.
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { PORT, HOST, DATABASE, ORIGINS, TRUST_PROXY, CASH_MODE, CASH_CODE, OWNER_CODE, RN_CLIENT_ID, RN_DESTINATION, RN_WEBHOOK_SECRET } = process.env;
  const running = await start({
    port: Number(PORT) || 8787, host: HOST || "127.0.0.1", file: DATABASE || undefined, proxy: TRUST_PROXY === "1",
    origins: (ORIGINS || "https://teshi2525.github.io,http://localhost:8124,http://127.0.0.1:8124").split(",").map((o) => o.trim()),
    cash: { mode: CASH_MODE, code: CASH_CODE, ownerCode: OWNER_CODE, request: { clientId: RN_CLIENT_ID, destination: RN_DESTINATION, secret: RN_WEBHOOK_SECRET } },
  });
  console.log(`DualTrading server on port ${running.port}`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => running.stop().then(() => process.exit(0)));
}
