// Shared by every page: the header, the footer, the demo wallet and records.
// To add a page to the menu, add one line to PAGES.
const PAGES = [
  { id: "home", label: "Menu", href: "index.html#menu" },
  { id: "play", label: "Trade", href: "play.html" },
  { id: "duelpass", label: "DuelPass", href: "duelpass.html" },
  { id: "settings", label: "Settings", href: "settings.html" },
  { id: "leaderboard", label: "Leaderboard", href: "leaderboard.html" },
  { id: "rules", label: "Rules", href: "rules.html" },
  { id: "tickduel", label: "TickDuel", href: "tickduel/" }, // the other version of the site
];

// Without a server, the demo wallet lives in this browser only, and anyone can
// edit it. With one (online.js), the server keeps the credits and records, and
// this only shows them. Never use the browser's for anything worth real money.
const Wallet = {
  KEY: "chart-duel-demo", // the site's old name, kept so nobody loses their credits
  START: 1000,
  MOST: 100000,
  memory: null,

  read() {
    if (Online.on) {
      const { balance = 0, played = 0, passed = 0, streak = 0, bestStreak = 0, bestPercent = null, rating = 1000 } = Online.account ?? {};
      return { balance, history: [], stats: { played, wins: passed, streak, bestStreak, bestPercent, rating } };
    }
    if (this.memory) return this.memory;
    let data = null;
    try { data = JSON.parse(localStorage.getItem(this.KEY)); } catch { /* storage is blocked or damaged */ }
    if (!data || !Number.isFinite(data.balance) || !Array.isArray(data.history)) data = { balance: this.START, history: [] };
    if (!data.stats || !Number.isFinite(data.stats.rating)) {
      data.stats = freshStats();
      for (const match of [...data.history].reverse()) addToStats(data.stats, match);
    }
    return data;
  },

  write(data) {
    if (Online.on) throw new Error("Only the server changes credits and records.");
    try {
      localStorage.setItem(this.KEY, JSON.stringify(data));
      this.memory = null;
    } catch {
      this.memory = data; // storage is blocked: keep it until the page closes
    }
    this.show();
  },

  change(amount) {
    const data = this.read();
    data.balance = Math.min(this.MOST, Math.max(0, Math.round((data.balance + amount) * 100) / 100));
    this.write(data);
    return data.balance;
  },

  // Adds free demo credits. Gives back what it earned in the DuelPass, or null.
  async deposit(amount) {
    if (!Online.on) {
      const before = this.read().balance;
      return this.change(amount) > before ? Pass.deposited() : null;
    }
    const from = Pass.data.points, { account, gained } = await Online.ask("wallet/demo", { amount });
    Online.take(account);
    return gained ? Pass.earned(from, account.points) : null;
  },

  record(match) {
    const data = this.read();
    addToStats(data.stats, match);
    data.history = [match, ...data.history].slice(0, 20);
    this.write(data);
  },

  reset() { this.write({ balance: this.START, history: [], stats: freshStats() }); },

  show() {
    for (const spot of document.querySelectorAll("[data-balance]")) spot.textContent = Online.on && !Online.account ? "Log in" : money(this.read().balance);
  },
};

// ---------- Records and the practice leaderboard ----------

// The traders you meet in practice. They are all bots, and their ratings are
// made up, so the site must always say so.
const RIVALS = [
  { name: "Old Crane", rating: 1480 }, { name: "Salt Monk", rating: 1390 }, { name: "Night Heron", rating: 1310 },
  { name: "Iron Carp", rating: 1235 }, { name: "Paper Tiger", rating: 1160 }, { name: "Kage", rating: 1090 },
  { name: "Ninth Ronin", rating: 1030 }, { name: "Mizu", rating: 960 }, { name: "Loud Cicada", rating: 890 },
  { name: "Wet Lantern", rating: 810 },
];

function freshStats() {
  return { played: 0, wins: 0, losses: 0, ties: 0, streak: 0, bestStreak: 0, bestPercent: null, rating: 1000 };
}
function addToStats(stats, match) {
  stats.played++;
  if (match.result === "Won") { stats.wins++; stats.streak++; }
  else if (match.result === "Lost") { stats.losses++; stats.streak = 0; }
  else stats.ties++;
  stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
  // As a share of the account, because accounts come in different sizes.
  if (match.account) stats.bestPercent = Math.max(stats.bestPercent ?? -100, (match.mine / match.account) * 100);
  if (match.friend) return; // friends could help each other climb, so these don't move your rating
  // Finishing ahead of a higher-rated trader is worth more, as in chess.
  const rival = match.rating ?? RIVALS.find((r) => r.name === match.rival)?.rating ?? 1000;
  const expected = 1 / (1 + 10 ** ((rival - stats.rating) / 400));
  const score = match.ahead ?? { Won: 1, Tied: 0.5, Lost: 0 }[match.result] ?? 0.5;
  stats.rating = Math.max(100, Math.round(stats.rating + 32 * (score - expected)));
}
function standings() {
  // With a server these are real people. Someone new has no place yet.
  if (Online.on) {
    const { board, account } = Online;
    return !account || board.some((row) => row.you) ? board : [...board, { place: "", name: Profile.shown, rating: account.rating, you: true }];
  }
  const { rating } = Wallet.read().stats;
  return [...RIVALS, { name: Profile.shown, rating, you: true }]
    .sort((a, b) => b.rating - a.rating || (a.you ? -1 : 1))
    .map((row, i) => ({ ...row, place: i + 1 }));
}

function money(amount, showPlus = false) {
  const sign = amount < 0 ? "-" : showPlus && amount > 0 ? "+" : "";
  const cents = Number.isInteger(amount) ? 0 : 2; // $20, but $9.50
  return `${sign}$${Math.abs(amount).toLocaleString("en-US", { minimumFractionDigits: cents, maximumFractionDigits: cents })}`;
}

// ---------- Header and footer ----------

const current = document.body.dataset.page;

// "rough" gives the red seal its worn edge.
document.body.insertAdjacentHTML("afterbegin", `
  <svg width="0" height="0" style="position:absolute" aria-hidden="true">
    <filter id="rough" x="-5%" y="-15%" width="110%" height="130%">
      <feTurbulence type="fractalNoise" baseFrequency=".03" numOctaves="3" seed="5"/>
      <feDisplacementMap in="SourceGraphic" scale="6" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </svg>`);

const headerSpot = document.getElementById("site-header");
if (headerSpot) {
  const links = PAGES.map((page) =>
    `<a href="${page.href}"${page.id === current ? ' aria-current="page"' : ""}>${page.label}</a>`).join("");
  headerSpot.innerHTML = `
    <header class="site-header">
      <a class="brand" href="index.html#menu">DualTrading</a>
      <nav aria-label="Main">${links}</nav>
      <a class="header-wallet" href="wallet.html"${current === "wallet" ? ' aria-current="page"' : ""} aria-label="Wallet">
        <svg viewBox="0 0 40 30" aria-hidden="true"><path d="M7 16c0-7 6-10 13-10 3 0 6 .7 8 2l4-3v6c2 1.500 3 3 3 5h2v5h-3c-1 2-2 3-4 4v3h-5v-2h-8v2h-5v-4c-3-2-5-5-5-8zM6 13c-3-1-3-5 0-5M17 9h6M29 13v.5"/></svg>
        <span data-balance></span>
      </a>
    </header>`;
}
const footerSpot = document.getElementById("site-footer");
if (footerSpot) {
  footerSpot.innerHTML = `
    <footer class="site-footer">
      Practice version. Demo credits only, no real money. Charts by
      <a href="https://www.tradingview.com/">TradingView Lightweight Charts™</a>.
      <a href="terms.html">Terms and Conditions</a>
      <a href="privacy.html">Privacy Policy</a>
      <a href="cookies.html">Cookie Policy</a>
    </footer>`;
}
Wallet.show();
document.addEventListener("DOMContentLoaded", () => Online.refresh()); // once every script is listening
