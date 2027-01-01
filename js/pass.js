// The DuelPass: what earns DualPoints (DP), what they unlock, and the visitor's
// name and badges. Loaded in the head of every page, before look.js, which asks
// it which themes are unlocked.
//
// Without a server this lives in the browser, like the demo wallet, and anyone can
// edit it. With one (online.js), the server counts the points and decides what
// they unlock, and this only shows it. The server reads TIERS and POINTS from here.

const BADGES = {
  s1: { name: "S1", about: "Here since Season 1" },
  chud: { name: "DualChud", about: "Bought the top. Sold the bottom. Did it again." },
  fvg: { name: "FumbledValueGap", about: "Marked the gap perfectly. Traded the other way." },
  onemore: { name: "One More Trade", about: "It was not, in fact, the last one" },
  warrior: { name: "1v1 Warrior", about: "Never turns down an evaluation" },
  exit: { name: "Exit Liquidity", about: "Somebody had to buy it" },
  grass: { name: "Touched Grass", about: "Allegedly" },
};

const Pass = {
  KEY: "dualtrading-pass",
  SEASON: 1,
  FREE: ["ink"], // themes everyone starts with
  POINTS: { match: 5, win: 10, deposit: 50, withdraw: 20 },
  // "at" is the DP needed in all. Each step is a little longer than the last.
  TIERS: [
    { at: 10, badge: "s1" },
    { at: 50, theme: "pirate" },
    { at: 100, badge: "chud" },
    { at: 160, theme: "space" },
    { at: 230, badge: "fvg" },
    { at: 310, theme: "anime" },
    { at: 400, badge: "onemore" },
    { at: 500, badge: "warrior" },
    { at: 610, theme: "wallstreet" },
    { at: 730, badge: "exit" },
    { at: 860, badge: "grass" },
    { at: 1000, theme: "samurai" },
  ],
  data: null,

  load() {
    if (Online.on) { this.data = { points: Online.account?.points ?? 0, deposited: "", withdrew: false }; return; }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.KEY)); } catch { /* use the defaults */ }
    if (Number.isFinite(saved?.points) && saved.points >= 0) {
      this.data = { points: Math.floor(saved.points), deposited: typeof saved.deposited === "string" ? saved.deposited : "", withdrew: !!saved.withdrew };
      return;
    }
    // Matches played before the DuelPass existed count too.
    let played = 0, wins = 0;
    try { ({ played = 0, wins = 0 } = JSON.parse(localStorage.getItem("chart-duel-demo"))?.stats ?? {}); } catch { /* none yet */ }
    this.data = { points: (played * this.POINTS.match + wins * this.POINTS.win) || 0, deposited: "", withdrew: false };
    this.save();
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
  },

  // Adds points and says what that unlocked: { gained, from, to, unlocked }.
  add(points) {
    this.load(); // another tab may have earned some
    const from = this.data.points, to = this.data.points = from + points;
    this.save();
    return this.earned(from, to);
  },
  earned(from, to) { return { gained: to - from, from, to, unlocked: this.TIERS.filter((tier) => tier.at > from && tier.at <= to) }; },
  // A finished evaluation. Passing earns the win points on top.
  finished(won) { return this.add(this.POINTS.match + (won ? this.POINTS.win : 0)); },
  // Demo credits are free, so only the first deposit each day earns points.
  deposited() {
    this.load();
    const today = new Date().toLocaleDateString("sv"); // like 2027-01-31
    if (this.data.deposited === today) return null;
    this.data.deposited = today;
    this.save();
    return this.add(this.POINTS.deposit);
  },
  // Not used yet: the site has no withdrawals. Call it on someone's first one.
  withdrew() {
    this.load();
    if (this.data.withdrew) return null;
    this.data.withdrew = true;
    this.save();
    return this.add(this.POINTS.withdraw);
  },

  reached: (tier) => Pass.data.points >= tier.at,
  get next() { return this.TIERS.find((tier) => !this.reached(tier)) ?? null; },
  get tier() { return this.TIERS.filter(this.reached).length; },
  hasTheme(id) { return this.FREE.includes(id) || this.TIERS.some((tier) => tier.theme === id && this.reached(tier)); },
  hasBadge(id) { return this.TIERS.some((tier) => tier.badge === id && this.reached(tier)); },
  // How far from the last tier to the next, out of 1.
  progress(points = this.data.points) {
    const next = this.TIERS.findIndex((tier) => tier.at > points);
    if (next < 0) return 1;
    const start = next ? this.TIERS[next - 1].at : 0;
    return (points - start) / (this.TIERS[next].at - start);
  },
};
Pass.load();

const Profile = {
  KEY: "dualtrading-profile",
  CHANGES: 3, // how many times the name can be changed
  SLOTS: 3, // how many badges can be worn
  data: null,

  load() {
    if (Online.on) {
      const { name = "Trader", changesLeft = 0, badges = [], hidden = false } = Online.account ?? {};
      this.data = { name, changes: this.CHANGES - changesLeft, badges, hidden };
      return;
    }
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(this.KEY)); } catch { /* use the defaults */ }
    const fine = typeof saved?.name === "string" && !this.problem(saved.name);
    this.data = {
      name: fine ? saved.name : `Trader ${1000 + Math.floor(Math.random() * 9000)}`,
      changes: Number.isInteger(saved?.changes) ? Math.min(this.CHANGES, Math.max(0, saved.changes)) : 0,
      badges: Array.isArray(saved?.badges) ? [...new Set(saved.badges)].filter((id) => Object.hasOwn(BADGES, id)).slice(0, this.SLOTS) : [],
      hidden: !!saved?.hidden,
    };
    if (!fine) this.save();
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked */ }
  },

  get left() { return this.CHANGES - this.data.changes; },
  // What's wrong with a name, or "" if it's fine.
  problem(name) {
    if (name.length < 3 || name.length > 16) return "Use 3 to 16 characters.";
    if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(name)) return "Use letters, numbers, spaces, - and _ only.";
    return "";
  },
  async rename(typed) {
    const name = typed.trim().replace(/\s+/g, " ");
    const problem = this.problem(name);
    if (problem) throw new Error(problem);
    if (name === this.data.name) throw new Error("That's already your name.");
    if (!this.left) throw new Error("Your name is permanent now.");
    if (Online.on) { Online.take(await Online.ask("name", { name })); return; }
    this.data.name = name;
    this.data.changes++;
    this.save();
  },

  // Badges being worn. One that isn't unlocked any more is left out.
  get badges() { return this.data.badges.filter((id) => Pass.hasBadge(id)); },
  // Puts a badge on or takes it off. Returns false when every slot is full.
  wear(id) {
    const on = this.badges;
    if (on.includes(id)) this.data.badges = on.filter((b) => b !== id);
    else if (on.length >= this.SLOTS || !Pass.hasBadge(id)) return false;
    else this.data.badges = [...on, id];
    this.keep("badges", { badges: this.data.badges });
    return true;
  },
  hide(hidden) {
    this.data.hidden = hidden;
    this.keep("hide", { hidden });
  },
  // Shown at once. If the server says no, its own version comes back.
  keep(what, change) {
    if (!Online.on) { this.save(); return; }
    Object.assign(Online.account, change);
    Online.save();
    Online.ask(what, change).catch(() => Online.refresh());
  },
  // The name other people would see on the leaderboard.
  get shown() { return this.data.hidden ? "Anonymous" : this.data.name; },
};
Profile.load();
