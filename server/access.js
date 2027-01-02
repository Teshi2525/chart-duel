// The countries DualTrading isn't open in, and the way in for invited testers.
//
// Cloudflare says which country a visit comes from, and cloudflare/worker.js asks
// here. A VPN can hide it, so this keeps honest visitors out, not everyone.
// js/look.js does a rougher check for the copy on GitHub, which has no server.
// Change both, and the terms and the blocked page, if the list changes.
import { createHash, randomBytes } from "node:crypto";

export const BLOCKED = ["MY"]; // Malaysia
export const COOKIE = "dualtrading-access";
// People there can still read these, and the page that explains it.
const ALWAYS = ["/terms.html", "/privacy.html", "/cookies.html", "/rules.html", "/blocked.html", "/api/access", "/api/health", "/api/request-network"];
const DAY = 24 * 3600 * 1000, STAY = { owner: 365 * DAY, visitor: 30 * DAY };
const scrambled = (token) => createHash("sha256").update(token).digest("hex");

// The review copy is private, so there everyone needs a code.
export const PRIVATE = (path) => !["/blocked.html", "/developer.html", "/api/access", "/api/health", "/api/request-network"].includes(path);
export const shut = (country, path) => BLOCKED.includes(country) && !ALWAYS.includes(path);
export const cookieFrom = (request) => request.headers.get("cookie")?.match(/(?:^|;\s*)dualtrading-access=([\w-]{43})(?:;|$)/)?.[1] ?? null;

export class Access {
  constructor(store) { this.store = store; }
  // who: whose code it was, once it's been checked. Returns the cookie to send.
  let(who) {
    const token = randomBytes(32).toString("base64url"), now = Date.now(), stay = STAY[who];
    this.store.run("DELETE FROM access WHERE expires < ?", now);
    this.store.run("INSERT INTO access (token, expires) VALUES (?, ?)", scrambled(token), now + stay);
    return `${COOKIE}=${token}; Path=/; Max-Age=${stay / 1000}; HttpOnly; Secure; SameSite=Lax`;
  }
  has(token) { return !!token && !!this.store.get("SELECT 1 AS found FROM access WHERE token = ? AND expires > ?", scrambled(token), Date.now()); }
}
