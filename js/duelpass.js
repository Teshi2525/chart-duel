// The DuelPass page. Point at a reward and the stage shows it: a theme plays
// its music over a live chart, then fades to the menu in that theme. Nothing
// here changes your saved chart until you choose "Use this theme".
const part = (id) => document.getElementById(id);
const CHART_TIME = 5600; // how long the chart shows before the menu, in ms
const REWARDS = [{ at: 0, theme: "ink" }, ...Pass.TIERS];
const isOpen = (reward) => Pass.data.points >= reward.at;
const nameOf = (reward) => (reward.theme ? Look.THEMES[reward.theme].label : BADGES[reward.badge].name);

// ---------- The stage ----------

const Stage = {
  node: part("stage"),
  chartBox: document.querySelector(".stage-chart"),
  menuBox: document.querySelector(".stage-menu"),
  pinBox: document.querySelector(".stage-pin"),
  black: document.querySelector(".stage-black"),
  theme: null,
  timers: [],

  setUp() {
    if (!window.LightweightCharts) { this.chartBox.textContent = "The chart didn't load. Check your internet connection and refresh the page."; return; }
    // A chart of its own, kept apart from the one you've set up.
    this.layout = { ...Layout.fresh(), timeframe: "15s" };
    Layout.data = this.layout;
    this.market = new Market(20270707);
    this.view = new ChartView(this.chartBox, this.market);
    this.scene = new Scene(this.chartBox, { dim: true });
    this.trader = new Trader();
    setInterval(() => {
      if (document.hidden || !this.theme || this.node.dataset.view !== "chart") return;
      this.view.addTick(this.market.tick());
      this.brackets?.check();
      if (!this.trader.position && this.market.time % 8 === 0) this.trade();
    }, TICK_MS);
  },
  // An example trade, so you can see how the theme draws your levels.
  trade() {
    const { market, trader, brackets } = this;
    const recent = market.seconds.slice(-300), swing = Math.max(...recent.map((b) => b.high)) - Math.min(...recent.map((b) => b.low));
    const far = Math.max(4, Math.round(swing * 0.28));
    trader.trade(2, market.price);
    brackets.changed();
    brackets.set("stop", market.price - far);
    brackets.set("target", market.price + Math.round(far * 1.5));
  },

  later(ms, fn) { this.timers.push(setTimeout(fn, ms)); },
  show(reward) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.theme = reward.theme ?? null;
    this.menuBox.replaceChildren();
    this.node.classList.toggle("pin", !reward.theme);
    if (!reward.theme) {
      this.node.dataset.theme = Look.data.theme;
      this.black.classList.remove("on");
      this.pinBox.replaceChildren(badgeArt(reward.badge, ""));
      return;
    }
    const { theme } = reward;
    this.node.dataset.theme = theme;
    if (this.view) {
      this.layout.theme = Look.THEMES[theme].chart;
      this.view.restyle();
      this.view.resetView();
      this.scene.show(this.view.theme.scene);
      this.brackets?.destroy();
      if (this.trader.position) this.trader.flatten(this.market.price);
      this.brackets = new Brackets(this.view, this.chartBox, { trader: this.trader, market: this.market, theme, flatten: (price) => this.trader.flatten(price), closed() {} });
      this.brackets.layer.inert = true;
      this.trade();
    }
    this.look("chart", 220);
    this.later(1300, () => this.openMenu(theme));
    this.later(CHART_TIME, () => this.look("menu"));
  },
  // The real menu, in a window of its own, made small.
  openMenu(theme) {
    if (this.menuBox.firstChild) return;
    const frame = el("iframe", { title: `The menu in ${Look.THEMES[theme].label}`, src: `index.html?preview=${theme}`, tabIndex: -1, scrolling: "no" });
    frame.addEventListener("load", () => { frame.dataset.ready = "yes"; });
    this.menuBox.append(frame);
    this.fit();
  },
  fit() {
    const frame = this.menuBox.firstChild, { clientWidth: w, clientHeight: h } = this.menuBox;
    if (!frame || !w) return;
    // Wide enough for the computer layout, or a phone's own on a phone.
    const wide = w < 560 ? Math.max(w, 390) : Math.max(1240, 780 * w / h);
    Object.assign(frame.style, { width: `${wide}px`, height: `${wide * h / w}px`, scale: String(w / wide) });
  },
  // Fades to black and comes back on the chart or the menu.
  look(view, out = 650) {
    for (const [name, id] of [["chart", "see-chart"], ["menu", "see-menu"]]) part(id).setAttribute("aria-pressed", String(name === view));
    this.black.style.transitionDuration = `${out}ms`;
    this.black.classList.add("on");
    if (view === "menu" && this.theme) this.openMenu(this.theme);
    const since = performance.now();
    const swap = () => {
      if (view === "menu" && !this.menuBox.firstChild?.dataset.ready && performance.now() - since < 6000) { this.later(100, swap); return; }
      this.node.dataset.view = view;
      this.black.style.transitionDuration = "900ms";
      this.black.classList.remove("on");
    };
    this.later(out + 120, swap);
  },
  // You chose what to look at, so it stays there.
  choose(view) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.look(view, 350);
  },
};
new ResizeObserver(() => Stage.fit()).observe(Stage.node);
part("see-chart").addEventListener("click", () => Stage.choose("chart"));
part("see-menu").addEventListener("click", () => Stage.choose("menu"));

// ---------- Music ----------

const soundButton = part("stage-sound");
function showSoundButton() {
  const heard = Sound.playing && Sound.ctx?.state === "running";
  soundButton.textContent = heard ? "Stop the music" : "Play the music";
  soundButton.hidden = !Stage.theme;
}
function hear(theme) {
  if (!theme) { Sound.stopMusic(1); showSoundButton(); return; }
  if (Sound.playing) Sound.follow(theme);
  else Sound.startMusic(0, { theme });
  showSoundButton();
  setTimeout(showSoundButton, 300); // browsers may hold sound back until a click
}
soundButton.addEventListener("click", () => {
  if (Sound.playing && Sound.ctx?.state === "running") Sound.stopMusic(0.5);
  else {
    if (!Sound.data.music) { Sound.data.music = true; Sound.save(); }
    Sound.wake();
    hear(Stage.theme);
  }
  setTimeout(showSoundButton, 300);
});
// Any click lets music that is being held back begin.
document.addEventListener("pointerdown", () => { if (Sound.playing) { Sound.wake(); setTimeout(showSoundButton, 300); } });

const show = part("show");
show.addEventListener("pointerleave", (event) => {
  clearTimeout(hovering);
  if (event.pointerType === "mouse") { Sound.stopMusic(1.2); showSoundButton(); }
});
Stage.node.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse" && Stage.theme && !Sound.playing && Sound.data.music) hear(Stage.theme); });

// ---------- Picking a reward ----------

let picked = null, hovering = 0;
function pick(reward, { sound = true } = {}) {
  if (picked !== reward) {
    picked = reward;
    for (const button of part("track").querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.reward === reward));
    Stage.show(reward);
    showWords();
  }
  if (sound) hear(reward.theme);
  else showSoundButton();
}

function showWords(news = "") {
  const reward = picked, { points } = Pass.data, { theme, badge } = reward;
  part("points").textContent = points.toLocaleString("en-US");
  const next = Pass.next;
  part("to-go").textContent = next ? `${next.at - points} to ${nameOf(next)}` : "Season complete";
  part("fill").style.width = `${Pass.progress() * 100}%`;
  part("picked-name").textContent = nameOf(reward);
  part("picked-about").textContent = theme ? Look.THEMES[theme].about : BADGES[badge].about;
  const missing = reward.at - points, wins = Math.ceil(missing / (Pass.POINTS.match + Pass.POINTS.win));
  const using = theme ? Look.data.theme === theme : Profile.badges.includes(badge);
  part("picked-state").textContent = news || (missing > 0 ? `${missing} DP to go. That's ${wins} ${wins === 1 ? "pass" : "passes"}.`
    : using ? (theme ? "You're using this theme." : "You're wearing this badge.") : reward.at ? "Unlocked." : "Everyone starts with this one.");
  const buttons = [];
  if (isOpen(reward) && theme && !using) buttons.push(el("button", { type: "button", class: "button red", onclick: () => { useTheme(theme); } }, "Use this theme"));
  if (isOpen(reward) && badge) buttons.push(el("button", { type: "button", class: `button${using ? " secondary" : " red"}`, onclick: () => {
    showWords(Profile.wear(badge) ? "" : `You're wearing ${Profile.SLOTS} already. Take one off first.`);
  } }, using ? "Take it off" : "Wear it"));
  if (theme) buttons.push(el("button", { type: "button", class: "button secondary", onclick: () => showEnding("Won") }, "See the pass screen"));
  part("picked-buttons").replaceChildren(...buttons);
}
function useTheme(theme) {
  Layout.load(); // your own chart, not the one on the stage
  wearTheme(theme);
  Layout.data = Stage.layout ?? Layout.data;
  showPageScene();
  showWords();
}

part("track").append(...REWARDS.map((reward, i) => {
  const { at, theme, badge } = reward, open = isOpen(reward);
  // Each item draws the line from halfway before it to halfway after it.
  const along = (from, to) => (from && to ? Math.max(0, Math.min(1, (Pass.data.points - from.at) / (to.at - from.at))) : 0);
  const reach = Math.max(0, along(REWARDS[i - 1], reward) * 2 - 1) * 50 + Math.min(1, along(reward, REWARDS[i + 1]) * 2) * 50;
  const button = el("button", { type: "button", "aria-pressed": "false" },
    theme ? el("span", { class: "banner" }, el("img", { src: `art/thumb-${theme}.webp`, alt: "", draggable: false })) : el("span", { class: "pinned" }, badgeArt(badge, "")),
    el("strong", {}, breakable(nameOf(reward))),
    open ? null : el("span", { class: "visually-hidden" }, "Locked."));
  button.reward = reward;
  button.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "mouse") return;
    clearTimeout(hovering);
    hovering = setTimeout(() => pick(reward), 170); // not while just passing over
  });
  button.addEventListener("click", () => { clearTimeout(hovering); pick(reward); });
  button.addEventListener("focus", () => { if (button.matches(":focus-visible")) pick(reward); });
  return el("li", { class: `${theme ? "theme" : "badge-tier"}${open ? " open" : ""}${i === REWARDS.length - 1 ? " last" : ""}`, style: `--reach:${reach}%` },
    button, el("span", { class: "at" }, at ? `${at.toLocaleString("en-US")} DP` : "Start"));
}));

part("earn").append(...[
  [Pass.POINTS.match, "Finish an evaluation", "Pass or not. Leaving early doesn't count."],
  [Pass.POINTS.win, "Pass it", "On top of the points for finishing."],
  [Pass.POINTS.deposit, "Add to your wallet", "The first time each day."],
  [Pass.POINTS.withdraw, "Your first withdrawal", "Once withdrawals open. They don't exist yet."],
].map(([points, what, note]) => el("div", {}, el("dt", {}, `+${points}`), el("dd", {}, el("strong", {}, what), el("span", {}, note)))));

// ---------- The win and lose screens ----------

let ending = null;
function showEnding(result) {
  const { theme } = Stage, host = part("finish-demo"), page = document.querySelector("main");
  closeEnding();
  Sound.stopMusic(0.3);
  if (Stage.node.dataset.view !== "chart") Stage.choose("chart");
  const other = result === "Won" ? "Lost" : "Won";
  const content = el("div", {}, el("p", { class: "line" }, `This is how a ${result === "Won" ? "pass" : "fail"} looks in ${Look.THEMES[theme].label}.`),
    el("div", { class: "finish-go" }, el("button", { type: "button", class: "button red again", onclick: closeEnding }, "Back to the DuelPass"),
      el("div", { class: "ways" }, el("button", { type: "button", onclick: () => showEnding(other) }, other === "Won" ? "See a pass" : "See a fail"))));
  host.hidden = false;
  page.inert = true;
  document.body.style.overflow = "hidden";
  const photo = Stage.view && Look.moving ? photograph(Stage, true) : null;
  ending = new Finish(host, { theme, result, photo, content, title: result === "Won" ? "Passed" : "Try Again", ready() { content.querySelector(".again").focus({ preventScroll: true }); } });
  Sound.play(result === "Won" ? "win" : "lose", 1, theme);
}
function closeEnding() {
  if (!ending) return;
  ending.destroy();
  ending = null;
  part("finish-demo").hidden = true;
  document.querySelector("main").inert = false;
  document.body.style.overflow = "";
}
part("finish-demo").addEventListener("pointerdown", () => ending?.skip());
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeEnding(); });

Stage.setUp();
// Start on the next theme to aim for, in silence.
pick(REWARDS.find((reward) => reward.theme && !isOpen(reward)) ?? REWARDS[REWARDS.length - 1], { sound: false });
const pickedItem = part("track").querySelector('[aria-pressed="true"]').parentNode;
part("track").scrollLeft = pickedItem.offsetLeft - part("track").clientWidth / 2 + pickedItem.offsetWidth / 2;
