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

// The test checkout only goes along while it's switched on, or with CHECKOUT=yes to
// try it on your own computer. The server there goes by .dev.vars instead.
if (process.env.CHECKOUT !== "yes" && /"CASH_MODE": "off"/.test(readFileSync(join(here, "wrangler.jsonc"), "utf8"))) for (const name of ["checkout.html", "js/checkout.js"]) rmSync(join(site, name));

writeFileSync(join(here, "website.js"), asModule());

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
// The pages have wording for the copy without a server too, hidden on the screen.
// Here it goes completely, so that nobody reads two answers to one question.
for (const name of readdirSync(site)) {
  if (!name.endsWith(".html")) continue;
  const path = join(site, name), text = readFileSync(path, "utf8")
    .replace(/^[ \t]*<(li|p|tr) class="(?:[\w-]+ )*offline-only">.*?<\/\1>\n/gm, "")
    .replace(/<span class="offline-only">.*?<\/span>/g, "");
  if (text.includes("offline-only")) throw new Error(`build.mjs left some offline-only wording in ${name}`);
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
