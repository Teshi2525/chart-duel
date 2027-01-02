// The link to the DualTrading server, in server/. It keeps accounts, balances,
// records and DualPoints, and runs every evaluation. Loaded first in the head of
// every page.
//
// SERVER is its address, like "https://play.example.com". While it's empty there
// is no server, and everything stays in this browser as a practice version.
// Filling it in switches the whole site over, and shows the terms and rules
// written for it (see .online-only in css/styles.css), so everyone is asked to
// agree again.
const Online = {
  SERVER: "",
  KEY: "dualtrading-online",
  url: "",
  token: "", // shows the server who is logged in, instead of a password
  name: "", // whoever last logged in here
  account: null, // the server's own numbers, as last heard
  board: [], // the leaderboard
  playing: 0, // the evaluation this browser last saw running

  get on() { return !!this.url; },
  // To try the site with a server on your own computer, add
  // ?server=http://127.0.0.1:8787 to the address. It only works on a local copy,
  // so nobody can be sent a link that gives their password to someone else.
  find() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return this.SERVER;
    const asked = new URLSearchParams(location.search).get("server");
    try {
      if (asked !== null) sessionStorage.setItem("dualtrading-server", /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(asked) ? asked : "");
      return sessionStorage.getItem("dualtrading-server") || this.SERVER;
    } catch { return this.SERVER; }
  },
  load() {
    this.url = this.find();
    document.documentElement.classList.toggle("online", this.on);
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.KEY)); } catch { /* none yet */ }
    if (!saved || saved.url !== this.url) saved = {};
    Object.assign(this, { token: saved.token ?? "", name: saved.name ?? "", account: saved.token ? saved.account ?? null : null, board: saved.board ?? [], playing: saved.playing ?? 0 });
  },
  // Whether evaluations cost real money. The server says so once you're logged in.
  get live() { return this.on && ["live", "review", "own"].includes(this.account?.cash?.mode); },
  save() {
    const { url, token, name, account, board, playing } = this;
    try { localStorage.setItem(this.KEY, JSON.stringify({ url, token, name, account, board, playing })); } catch { /* storage is blocked: it lasts until the page closes */ }
  },

  // Asks the server for something. Anything it refuses is thrown, in words that
  // can be shown to the visitor.
  async ask(path, body = null) {
    const { token } = this;
    let response, answer = {};
    try {
      response = await fetch(`${this.url}/api/${path}`, {
        method: body ? "POST" : "GET", signal: AbortSignal.timeout(15000), body: body && JSON.stringify(body),
        headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      answer = await response.json();
    } catch { if (!response || response.ok) throw new Error("Our server isn't answering. Check your internet connection and try again."); }
    if (response.ok) return answer;
    // Logged out somewhere else, or after 30 days.
    if (response.status === 401 && token && token === this.token && !["login", "recover"].includes(path)) this.forget();
    throw new Error(answer.error ?? "Something went wrong on our side. Try again in a moment.");
  },

  // News about the account. Pages that show it listen for "account".
  take(news) {
    this.account = { ...this.account, ...news };
    this.name = this.account.name;
    this.save();
    this.tell();
  },
  tell() {
    Pass.load();
    Profile.load();
    Wallet.show();
    dispatchEvent(new Event("account"));
  },
  // After logging in, or making an account.
  enter({ token, account }) {
    Object.assign(this, { token, account: null, playing: 0 });
    this.take(account);
  },
  forget() {
    Object.assign(this, { token: "", account: null, playing: 0 });
    this.save();
    this.tell();
  },
  // The latest numbers. Without a connection the page keeps the last ones.
  async refresh() {
    if (!this.on) return;
    try {
      const [account, board] = await Promise.all([this.token ? this.ask("account") : null, this.ask("leaderboard")]);
      this.board = board;
      if (account && this.token) this.take(account); else { this.save(); this.tell(); }
    } catch { /* told when they try to do something */ }
  },
};
Online.load();
// Another tab has logged in, out, or finished an evaluation.
addEventListener("storage", (event) => { if (Online.on && event.key === Online.KEY) { Online.load(); Online.tell(); } });
