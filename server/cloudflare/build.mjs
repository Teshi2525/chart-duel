// Gets two things ready for Cloudflare. site/ is the website's own files, switched
// to use this server. website.js is the rules the server shares with them. Nothing
// else from the repository goes along: not the server's code, the notes or TickDuel.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { asModule } from "../website.js";

const here = dirname(fileURLToPath(import.meta.url)), root = join(here, "../.."), site = join(here, "site");
const wanted = (path) => !basename(path).startsWith(".");
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
for (const name of readdirSync(root)) if (name.endsWith(".html") && wanted(name)) cpSync(join(root, name), join(site, name));
for (const folder of ["css", "js"]) cpSync(join(root, folder), join(site, folder), { recursive: true, filter: wanted });
mkdirSync(join(site, "art"));
for (const name of readdirSync(join(root, "art"))) if (name.endsWith(".webp") && wanted(name)) cpSync(join(root, "art", name), join(site, "art", name));

// The private test page only goes along while it's switched on, or with CHECKOUT=yes to
// try it on your own computer. The server there goes by .dev.vars instead.
if (process.env.CHECKOUT !== "yes" && !/"CASH_MODE": "test"/.test(readFileSync(join(here, "wrangler.jsonc"), "utf8"))) rmSync(join(site, "checkout.html"));

// COPY=review makes the private copy, where evaluations are open (wrangler.review.jsonc).
// COPY=own is the same, for the owners' own real money (wrangler.own.jsonc).
const own = process.env.COPY === "own", review = own || process.env.COPY === "review", CLOSED = "const OPEN = false;";
const rules = asModule();
if (!/^const OPEN = (true|false);$/m.test(rules)) throw new Error("build.mjs can't find OPEN in js/pass.js");
writeFileSync(join(here, "website.js"), review ? rules.replace(CLOSED, "const OPEN = true;") : rules);
const opened = review || !rules.includes(CLOSED);

// Stops the build if the thing it changes isn't there any more.
function change(name, before, after) {
  const path = join(site, name), text = readFileSync(path, "utf8");
  if (text.search(before) < 0) throw new Error(`build.mjs can't find ${before} in ${name}`);
  writeFileSync(path, text.replaceAll(typeof before === "string" ? before : new RegExp(before, "gm"), after));
}
change("js/online.js", 'SERVER: "",', "SERVER: location.origin,");
// TickDuel has its own address. Here, DualTrading is the only version.
const TICKDUEL = "https://teshi2525.github.io/chart-duel/tickduel/";
change("js/site.js", 'href: "tickduel/"', `href: "${TICKDUEL}"`);
change("index.html", 'href="tickduel/"', `href="${TICKDUEL}"`);
change("index.html", /^.*js\/version\.js.*\n/m, "");
if (review) {
  change("js/pass.js", /^const OPEN = (true|false);$/m, "const OPEN = true;");
  change("blocked.html", "<title>Not available here", own ? "<title>Developer page" : "<title>Private review copy");
  change("blocked.html", "DualTrading isn't available in Malaysia", own ? "Developer page" : "This is a private review copy");
  change("blocked.html", "We've paused the site there while we work through the local rules.", own ? "This copy takes real money, so only the owner's account can open it." : "It isn't open to customers. Enter the code you were given.");
  if (own) {
    change("blocked.html", "Have a code?", "Log in as Soup");
    change("blocked.html", "If you run or test DualTrading, enter your code once and this browser is let in.", "Enter your code. It opens your account, with your balance, payments and books.");
    change("blocked.html", "Let me in", "Open my account");
  }
  change("blocked.html", /^.*(If you already have an account|Not in Malaysia\?).*\n/m, "");
  for (const name of readdirSync(site)) if (name.endsWith(".html") && wanted(name)) {
    change(name, "</head>", '  <meta name="robots" content="noindex">\n</head>');
    change(name, "</body>", `  <p class="review-note">${own ? "Private copy. Real money, owners only." : "Review copy. Practice coins only, worth nothing."}</p>\n</body>`);
  }
}
if (own) cpSync(join(site, "blocked.html"), join(site, "developer.html"));
if (opened) change("index.html", "Evaluations open soon. ", "");
// The pages have wording for the copy without a server too, hidden on the screen.
// Here it goes completely, so that nobody reads two answers to one question.
for (const name of readdirSync(site)) {
  if (!name.endsWith(".html") || !wanted(name)) continue;
  const path = join(site, name);
  let text = readFileSync(path, "utf8");
  // And the same for before and after evaluations open.
  for (const gone of ["offline-only", opened ? "soon-only" : "open-only"]) {
    text = text.replace(new RegExp(`^[ \\t]*<(li|p|tr) class="(?:[\\w-]+ )*${gone}(?: [\\w-]+)*">.*?</\\1>\\n`, "gm"), "").replace(new RegExp(`<span class="${gone}">.*?</span>`, "g"), "");
    if (text.includes(gone)) throw new Error(`build.mjs left some ${gone} wording in ${name}`);
  }
  writeFileSync(path, text);
}
// Files with a ?v= code can be kept, because the code changes when they do.
writeFileSync(join(site, "_headers"), `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: SAMEORIGIN
  Referrer-Policy: strict-origin-when-cross-origin
/js/*
  Cache-Control: public, max-age=86400
/css/*
  Cache-Control: public, max-age=86400
/art/*
  Cache-Control: public, max-age=86400
`);
