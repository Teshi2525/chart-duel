// Two versions of the site live here side by side: this one (DualTrading) and
// TickDuel, in the tickduel folder. TickDuel opens first. Whichever one you
// pick is remembered, so the address always opens the version you used last.
// To open DualTrading first instead, change FIRST to "dualtrading".
(() => {
  const KEY = "dualtrading-version";
  const FIRST = "tickduel";
  const address = new URL(location.href);
  const asked = address.searchParams.get("version") === "dualtrading";
  const here = new URL(".", location.href).href;
  const fromThisVersion = address.hash === "#menu" ||
    (document.referrer.startsWith(here) && !document.referrer.startsWith(`${here}tickduel/`));

  let choice = null;
  try { choice = localStorage.getItem(KEY); } catch { /* storage is blocked */ }

  if (asked || fromThisVersion) {
    try { localStorage.setItem(KEY, "dualtrading"); } catch { /* storage is blocked */ }
    if (asked) {
      address.searchParams.delete("version");
      history.replaceState(null, "", address);
    }
  } else if ((choice ?? FIRST) === "tickduel" && location.protocol !== "file:") {
    window.goingToTickDuel = true; // so look.js leaves it alone
    location.replace("tickduel/"); // TickDuel can't run from a file, only from a website
  }
})();
