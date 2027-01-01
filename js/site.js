// Shared by every page: the header, the footer and the demo wallet.
// To add a page to the menu, add one line to PAGES.
const PAGES = [
  { id: "home", label: "Home", href: "index.html" },
  { id: "play", label: "Play", href: "play.html" },
  { id: "wallet", label: "Wallet", href: "wallet.html" },
  { id: "rules", label: "Rules", href: "rules.html" },
];

// The demo wallet lives in this browser only, and anyone can edit it.
// Never use it for anything worth real money.
const Wallet = {
  KEY: "chart-duel-demo",
  START: 1000,
  memory: null,

  read() {
    if (this.memory) return this.memory;
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (saved && Number.isFinite(saved.balance) && Array.isArray(saved.history)) return saved;
    } catch { /* storage is blocked or damaged: start fresh */ }
    return { balance: this.START, history: [] };
  },

  write(data) {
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
    data.balance += amount;
    this.write(data);
  },

  record(match) {
    const data = this.read();
    data.history = [match, ...data.history].slice(0, 20);
    this.write(data);
  },

  reset() { this.write({ balance: this.START, history: [] }); },

  show() {
    const spot = document.getElementById("header-balance");
    if (spot) spot.textContent = `Demo: ${money(this.read().balance)}`;
  },
};

function money(amount, showPlus = false) {
  const sign = amount < 0 ? "-" : showPlus && amount > 0 ? "+" : "";
  return `${sign}$${Math.abs(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

const current = document.body.dataset.page;
const links = PAGES.map((page) =>
  `<a href="${page.href}"${page.id === current ? ' aria-current="page"' : ""}>${page.label}</a>`).join("");

document.getElementById("site-header").innerHTML = `
  <header class="site-header"><div class="wrap">
    <a class="brand" href="index.html">Chart Duel</a>
    <nav aria-label="Main">${links}</nav>
    <span class="header-balance number" id="header-balance"></span>
  </div></header>`;

document.getElementById("site-footer").innerHTML = `
  <footer class="site-footer"><div class="wrap">
    Practice version. Demo credits only, no real money. Charts by
    <a href="https://www.tradingview.com/">TradingView Lightweight Charts™</a>.
  </div></footer>`;

Wallet.show();
