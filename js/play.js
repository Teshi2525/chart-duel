// The Trade page: choosing an evaluation, its clock, orders and the result.
const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("fees", "fee", FEES, Layout.data.fee, (v) => `$${v}`);
// The market is one choice, shown for both kinds of evaluation.
for (const [box, name] of [["markets", "market"], ["high-markets", "high-market"]]) {
  addChoices(box, name, Object.keys(MARKETS), Layout.data.market, (id) => MARKETS[id].label);
  $(box).addEventListener("change", (event) => {
    Layout.data.market = event.target.value;
    Layout.save();
    for (const other of document.querySelectorAll(`#markets [value="${event.target.value}"], #high-markets [value="${event.target.value}"]`)) other.checked = true;
    showTerms();
    showLive();
  });
}
const clockTime = (time) => new Date(time).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
// How long an evaluation lasts, in words.
function lastsFor(fee) {
  const { length, seconds, ends } = timingFor(fee, Live.now());
  return length === "day" ? `Until ${clockTime(ends)} New York time` : `${seconds / 60} minutes`;
}
// The rules for an evaluation bought now, on the market you've chosen.
const termsNow = (fee, size = 2, market = Layout.data.market) => evaluationFor(fee, size, { market, weekend: timingFor(fee, Live.now()).weekend });
$("fees").insertAdjacentHTML("beforeend", '<a href="#larger">Over $100</a>');
// Writes an evaluation's numbers into the spots for them inside a box.
function fillTerms(box, fee, size = 2) {
  const { account, target, loss, trades, point, reward } = termsNow(fee, size);
  const words = { account: money(account), target: `${money(target)} (5%)`, loss: loss === null ? "None" : money(loss), trades: `At least ${trades}`, point: money(point), time: lastsFor(fee), reward: money(reward) };
  for (const spot of box.querySelectorAll("[data-rule]")) spot.textContent = words[spot.dataset.rule];
}
// Whether you want real people, which needs a server, or practice bots.
const withPeople = () => Online.live || Online.on && new FormData($("lobby-form")).get("with") === "people";
const groupSize = () => Number(new FormData($("lobby-form")).get("size"));
// What the chosen evaluation costs and takes, before anyone buys it.
function showTerms() {
  const fee = Number(new FormData($("lobby-form")).get("fee"));
  const size = groupSize(), group = size > 2;
  fillTerms($("lobby-form"), fee, size);
  $("invite").textContent = group ? "Invite friends" : "Invite a friend";
  $("who-passes").textContent = group ? "If more than one of you meets all of these, the highest profit passes." : "If the other trader meets all of these too, the higher profit passes.";
  $("buy-evaluation").textContent = withPeople() ? `Find ${group ? "traders" : "a trader"}, ${money(fee)} fee` : `Buy for ${money(fee)} and start`;
}
addChoices("sizes", "size", GROUPS, 2, (n) => (n === 2 ? "1 on 1" : `${n} traders`));
$("fees").addEventListener("change", showTerms);
showTerms();

// The live price under the market choices, or why there isn't one.
function showLive() {
  const { label, price } = Live.markets[Layout.data.market], ready = Live.markets[Layout.data.market].ok(Live.now());
  const text = ready ? `${label} is at ${price.toLocaleString("en-US", { maximumFractionDigits: 1 })} right now.` : Live.running ? "Getting live prices..." : "";
  for (const line of document.querySelectorAll(".live-line")) if (line.textContent !== text) line.textContent = text;
}
setInterval(() => { if (!match && !$("lobby").hidden) showTerms(); if (!match) showLive(); }, 1000);

// The koi swim beside the lobby in the Yin Yang theme. Every other theme shows
// its own picture there instead (see scenes.js).
const koi = Look.data.theme === "ink" ? new KoiPainting($("painting")) : null;
if (koi) {
  Object.assign(koi, { night: true, ringDrawn: 1, speed: 0.1, place: { x: 0.97, y: 0.56, size: 0.36 } });
  koi.began -= 5000; // skip the arrival seen at the entrance
}
const roomForKoi = matchMedia("(min-width: 60.01rem)");
const restKoi = () => { if (koi) koi.paused = !!match || !roomForKoi.matches; };
roomForKoi.addEventListener("change", restKoi);

function showOnly(id) {
  for (const section of ["sign-in", "closed", "lobby", "high-room", "friend-room", "match", "result"]) $(section).hidden = section !== id;
  // The result covers the whole window, so the page behind it holds still.
  document.body.classList.toggle("trading", id === "match" || id === "result");
  restKoi();
  scrollTo(0, 0);
}

// ---------- Lobby ----------

let rival = null;
let others = []; // everyone you'd be compared with, as many as the group needs
// Picks someone near your rating, so most evaluations are a fair comparison.
function meetRival() {
  const { rating } = Wallet.read().stats;
  const near = [...RIVALS].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 5);
  const fresh = near.filter((r) => r !== rival);
  rival = fresh[Math.floor(Math.random() * fresh.length)];
  showRivals();
}
function showRivals() {
  const { rating } = Wallet.read().stats, size = groupSize();
  others = [rival, ...RIVALS.filter((r) => r !== rival).sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating))].slice(0, size - 1);
  if (withPeople()) {
    $("rival-line").textContent = `You'll be compared with ${size > 2 ? `${size - 1} other people` : "another person"} on the same live market. Your rating is ${rating}. The fee is only taken when ${size > 2 ? "everyone is" : "they're"} here${Online.live ? "" : ", and the credits are pretend"}.`;
    return;
  }
  if (size > 2) {
    $("rival-line").textContent = `You'll be compared with ${size - 1} other traders on the same live market: ${others.map((r) => r.name).join(", ")}. This is practice, so they're bots and the credits are pretend.`;
    return;
  }
  $("rival-line").textContent = `You'll be compared with ${rival.name}, who trades the same live market. Their rating is ${rival.rating}, and yours is ${rating}. This is practice, so they're a bot and the credits are pretend.`;
}
meetRival();
$("sizes").addEventListener("change", () => { showTerms(); showRivals(); });
$("with").addEventListener("change", () => { showTerms(); showRivals(); });
// With real money there's only one way in: against other people who are waiting.
function showWays() {
  $("with").hidden = $("invite").hidden = Online.live;
  document.querySelector('#fees [href="#larger"]').hidden = Online.live;
}
showWays();
addEventListener("account", () => { showWays(); showTerms(); showRivals(); });
restKoi();

const setups = Presets.all();
$("setup").append(new Option("What I used last", ""), ...setups.map((p) => new Option(p.name, p.id)));
$("setup").addEventListener("change", (event) => {
  const preset = setups.find((p) => p.id === event.target.value);
  if (preset) Presets.use(preset);
});

function chartReady(errorId = "lobby-error") {
  const ready = !!window.LightweightCharts;
  $(errorId).textContent = ready ? "" : "The chart didn't load. Check your internet connection and refresh the page.";
  return ready;
}

$("lobby-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!chartReady()) return;
  const form = new FormData(event.target);
  const fee = Number(form.get("fee"));
  enter({ fee, size: groupSize() });
});
$("free-chart").addEventListener("click", () => { if (chartReady()) start({ free: true }); });
$("closed-chart").addEventListener("click", () => { if (chartReady("closed-error")) start({ free: true }); });

// Charges the fee and starts, or says why it can't.
async function enter(terms) {
  if (Online.on) { Remote.buy(terms); return; }
  const problem = (text) => { showOnly("lobby"); $("lobby-error").textContent = text; };
  const id = Layout.data.market;
  if (!Live.markets[id].ok(Live.now())) {
    $("lobby-error").textContent = "Getting live prices. This can take a few seconds.";
    if (!(await Live.ready(id))) { problem("Live prices aren't coming through. Check your internet connection and try again. You haven't been charged."); return; }
  }
  if (match) return;
  if (!(await Running.claim())) { problem("You already have an evaluation open in another tab. Finish that one first."); return; }
  if (match) return;
  if (Wallet.read().balance < terms.fee) { Running.release(); problem("You don't have enough demo credits. Pick a smaller evaluation, or add more on the Wallet page."); return; }
  $("lobby-error").textContent = "";
  Wallet.change(-terms.fee);
  start({ ...terms, marketId: id });
}

// free: a made-up market with no clock, no other traders, no fee and no rules.
// friends: the people connected by friends.js. Bots fill the spots that are
// left, and are the same on every friend's page. saved: an evaluation that was
// already running, from Running. online: one run by the server, as it describes it.
function start({ fee = 0, size = 2, high = false, free = false, friends = null, marketId = "nas", starts = Live.now(), seed = crypto.getRandomValues(new Uint32Array(1))[0], saved = null, online = null }) {
  closeFinish();
  const timing = free ? null : timingFor(fee, starts), ends = (online ?? saved)?.ends ?? timing?.ends ?? Infinity;
  const terms = free ? null : online?.terms ?? evaluationFor(fee, size, { market: marketId, weekend: timing.weekend });
  const market = free ? new Market(seed) : Live.markets[marketId];
  match = {
    market, marketId, fee, high, free, size, seed, friend: !!friends, me: new Trader(terms), starts, ends,
    online: !!online, id: online?.id, mode: online?.mode, test: online?.money === "cash" && !Online.live, // paid for with test money
    rivals: free ? [] : online ? Remote.rivals(online.traders) : lineUp({ size, high, friends, seed, terms, market, saved, clock: { starts, seconds: timing.seconds } }),
    last: online?.you.price ?? market.price, // the last live price inside the evaluation
    get price() { return free ? market.price : this.last; },
    pace: Layout.data.pace, liveFrom: Date.now(), liveTicks: 0, // on the practice chart: when it last began, and how far it has come since
    toForm: 0, // how much of the candle you asked for is still to come
    end: saved?.end ?? null, // in a larger evaluation, who asked to end it: "you" or "them"
    how: "", // why it ended early
    over: false, // the clock has run out, and a friend's last score is on its way
  };
  if (saved) Object.assign(match.me, saved.me);
  showOnly("match");
  // Few seconds are known from before you came, so the short timeframes may be empty.
  if (!free && market.bars(new Map(TIMEFRAMES).get(Layout.data.timeframe)).length < 30) Layout.data.timeframe = "1m";
  match.terminal = new Terminal($("match"), market);
  match.brackets = new Brackets(match.terminal.view, $("match").querySelector(".chart-area"), {
    trader: match.me, market: match, flatten: (price) => match.me.flatten(price), closed: bracketClosed, placed: hideHint,
    moved: () => { if (match.online) Remote.levels(); },
  });
  if (saved) { match.brackets.changed(); Object.assign(match.brackets, saved.levels); }
  if (!free) { match.listener = { price: livePrice, gap: online ? null : replay, mended: () => match.terminal.redraw() }; market.listeners.add(match.listener); }
  $("match").querySelector(".pace-bar").hidden = !free;
  showPace();
  Finish.prepare(Look.data.theme);
  $("rival-name").textContent = size === 2 && !free ? nameOf(match.rivals[0]) : "";
  $("group").hidden = size === 2 || free;
  $("group").open = false;
  Sound.play("choose");
  matchMusic();
  $("bot-score").hidden = $("goals").hidden = free;
  $("leave").textContent = free ? "Exit" : "Leave";
  $("chart-name").textContent = free ? "Mystery NQ chart" : `${market.label}, live`;
  $("chart-badge").textContent = free ? "No timer" : `${money(fee)} evaluation${size > 2 ? `, ${size} traders` : ""}, ${match.test ? "test money" : Online.live ? "paid" : "demo credits"}`;
  $("quantity").value = clampQuantity(Layout.data.quantity);
  if (saved) replay(market.minutes.filter((bar) => bar.time + 60 > saved.seen));
  updatePosition();
  updateScores();
  Ending.show();
  Running.save();
  match.timer = setInterval(step, 200);
}

// The evaluation you're in is kept in this browser, so closing or refreshing the
// page doesn't lose it. Not with friends, whose pages need yours to be open.
const Running = {
  KEY: "chart-duel-running",
  saved: 0,
  TRADER: ["position", "average", "banked", "trades", "broke"],
  save() {
    if (!match || match.free || match.friend || match.online) return;
    this.saved = Date.now();
    const keep = (trader, ...more) => Object.fromEntries([...this.TRADER, ...more].map((key) => [key, trader[key]]));
    const { fee, size, high, marketId, seed, starts, ends, end, brackets } = match;
    try {
      localStorage.setItem(this.KEY, JSON.stringify({
        version: 1, fee, size, high, marketId, seed, starts, ends, end, seen: Math.floor(Math.min(Live.now(), ends) / 1000),
        me: keep(match.me), levels: { stop: brackets.stop, target: brackets.target, trail: brackets.trail },
        rivals: match.rivals.map(({ name, rating, bot }) => ({ name, rating, bot: keep(bot, "at", "price", "locked") })),
      }));
    } catch { /* storage is blocked */ }
  },
  read() {
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      return saved?.version === 1 && Object.hasOwn(MARKETS, saved.marketId) && saved.ends > 0 && saved.rivals?.length ? saved : null;
    } catch { return null; }
  },
  clear() { try { localStorage.removeItem(this.KEY); } catch { /* storage is blocked */ } this.release(); },
  // Only one tab can run it, or it could be paid twice. False if another has it.
  claim() {
    if (!navigator.locks || this.held) return Promise.resolve(true);
    return new Promise((resolve) => {
      navigator.locks.request(this.KEY, { ifAvailable: true }, (lock) => {
        if (!lock) { resolve(false); return null; }
        return new Promise((release) => { this.held = release; resolve(true); });
      });
    });
  },
  release() { this.held?.(); this.held = null; },
  // Carries on with it. What happened while the page was closed is played back.
  async resume() {
    if (this.resuming) return;
    this.resuming = true;
    const saved = this.read(), say = (title, text, ...more) => { $("friend-room").replaceChildren(el("h1", {}, title), el("div", { class: "panel friend-panel" }, el("p", { role: "status" }, text), ...more)); showOnly("friend-room"); };
    say("Your evaluation is still open", "Getting live prices, then you'll be back in it.");
    const claimed = await this.claim(), ready = claimed && await Live.ready(saved.marketId, 20000);
    this.resuming = false;
    if (match) return;
    const again = el("button", { type: "button", class: "button", onclick: () => this.resume() }, "Try again");
    if (!claimed) { say("Your evaluation is open in another tab", "Go back to that tab to keep trading.", again); return; }
    if (!ready) {
      this.release();
      say("Live prices aren't coming through", "Your evaluation is still running. Check your internet connection and try again.", again);
      return;
    }
    if (Live.markets[saved.marketId].minutes[0].time > saved.seen) { callOff(saved.fee); return; } // too long ago to know what happened
    start({ ...saved, saved });
  },
};
addEventListener("pagehide", () => Running.save());

// Live prices stopped for good, so nobody can be judged. The fee comes back.
function callOff(fee = match.fee) {
  if (match?.friend) { Friend.lost(); return; }
  if (match) cleanUp();
  Running.clear();
  Wallet.change(fee);
  showOnly("lobby");
  $("lobby-error").textContent = `Live prices stopped, so that evaluation was called off. Your ${money(fee)} fee is back in your wallet.`;
}

// Everyone you're compared with. A bot works out its own score and result, unless
// friends.js has fixed them. A friend's are filled in by friends.js.
function lineUp({ size, high, friends, seed, terms, market, saved, clock }) {
  const people = friends ?? [];
  // With friends, the seed picks the bots, so everyone gets the same ones.
  const random = seededRandom(seed);
  const pool = saved ? saved.rivals : !friends ? (high ? [rival] : others) : RIVALS.map((r) => [random(), r]).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
  const bots = pool.slice(0, size - 1 - people.length).map(({ name, rating }, i) => {
    const bot = Object.assign(new Bot(market, seed, i, terms, clock), saved?.rivals[i].bot);
    return { name, rating, bot, fixed: null, get score() { return this.fixed?.score ?? bot.score; }, get met() { return this.fixed?.met ?? bot.passed; } };
  });
  return [...people, ...bots];
}
const nameOf = ({ name, bot }) => (bot ? `${name} (bot)` : name);
const ordinal = (n) => `${n}${["th", "st", "nd", "rd"][n % 10 > 3 || (n > 10 && n < 14) ? 0 : n % 10]}`;

// Quiet music while you trade, if you want it.
function matchMusic() {
  const on = Sound.data.music && Sound.data.inMatch;
  if (on) Sound.startMusic(0, { quiet: true }); else Sound.stopMusic(0.6);
  $("match-sound").textContent = on ? "Music on" : "Music off";
  $("match-sound").setAttribute("aria-pressed", String(on));
}
$("match-sound").addEventListener("click", () => {
  const on = Sound.data.music && Sound.data.inMatch;
  Sound.data.inMatch = !on;
  if (!on) Sound.data.music = true;
  Sound.save();
  matchMusic();
});

const timeNow = () => (match?.online ? Remote.now() : Live.now());

// Keeps everything up with the clock. Browsers slow down background tabs, so
// this goes by the real time, not by how often it runs.
function step() {
  if (match.over) return;
  if (match.online) { Remote.step(); return; }
  if (match.free) {
    if (match.pace !== "live") return;
    const now = Date.now();
    let due = Math.floor((now - match.liveFrom) / TICK_MS) - match.liveTicks;
    if (due > 750) {
      // Left in the background, it just carries on from where it was.
      match.liveFrom += due * TICK_MS;
      due = 0;
    }
    match.liveTicks += due;
    advance(due);
    return;
  }
  const now = timeNow(), { market } = match, ok = market.ok(now);
  // Bots stay a second behind, so late prices reach them in the right place.
  if (ok || now < match.ends) for (const { bot } of match.rivals) if (bot && ok) bot.run(Math.min(now - 1000, match.ends));
  $("feed-news").hidden = ok;
  if (match.high && ok) Ending.bots(now);
  if (!match) return;
  updateScores();
  if (match.friend) Friend.score(myScore());
  else if (Date.now() - Running.saved > 5000) Running.save();
  if (now < match.ends) return;
  // Without the last prices nobody can be judged fairly, so wait a while for them.
  if (ok) timeUp(); else if (now > match.ends + 120000) callOff();
}

// A new live price. Prices after the end don't count.
function livePrice(bar) {
  const { terminal, brackets, me } = match;
  terminal.tick(bar);
  if (match.over || bar.time * 1000 >= match.ends) return;
  if (!match.online) { // the server does this with its own price
    match.last = bar.close;
    brackets.check();
    if (me.checkLimit(match.price)) overLimit();
  }
  if (bar.time !== match.drawn) { match.drawn = bar.time; terminal.indicators.tick(); }
}
// Plays back minutes that were missed, so stops, targets and the loss limit
// still happen. A stop inside one fills at its own level.
function replay(minutes) {
  const { me, brackets } = match;
  for (const price of minutes.flatMap((bar, i) => LiveMarket.path(bar, !i, match.ends))) {
    const { stop } = brackets;
    if (stop !== null && (match.last - stop) * (price - stop) < 0) { match.last = stop; brackets.check(); }
    match.last = price;
    brackets.check();
    if (me.checkLimit(price)) overLimit();
  }
}

// On the practice chart, switches between live and candle by candle.
function setPace(pace) {
  if (!match?.free || pace === match.pace) return;
  advance(match.toForm); // finish the candle on its way
  match.pace = Layout.data.pace = pace;
  Layout.save();
  match.liveFrom = Date.now();
  match.liveTicks = 0;
  showPace();
}
function showPace() {
  const byCandle = match.pace === "candle";
  for (const button of $("pace").children) button.setAttribute("aria-pressed", String(button.value === match.pace));
  $("next-candle").hidden = !byCandle;
}
$("pace").addEventListener("click", (event) => { const button = event.target.closest("button"); if (button) setPace(button.value); });

// Asks for the next candle on the timeframe you're looking at, or for five
// minutes at most. It forms quickly, tick by tick, so stops and targets inside
// it are still reached in the right order.
const LONGEST_STEP = 300;
function nextCandle() {
  if (!match?.free || match.pace !== "candle") return;
  advance(match.toForm); // finish the one before
  const size = Math.min(LONGEST_STEP, new Map(TIMEFRAMES).get(Layout.data.timeframe));
  match.toForm = size - (match.market.time % size);
  cancelAnimationFrame(match.forming);
  if (!Look.moving) { advance(match.toForm); return; }
  const each = Math.ceil(match.toForm / 12);
  const form = () => {
    if (!match || !match.toForm) return;
    advance(Math.min(each, match.toForm));
    match.forming = requestAnimationFrame(form);
  };
  form();
}
$("next-candle").addEventListener("click", nextCandle);

// Moves the practice chart on.
function advance(ticks) {
  if (ticks <= 0) return;
  const { market, terminal, brackets } = match;
  for (let i = 0; i < ticks; i++) {
    terminal.tick(market.tick());
    brackets.check();
  }
  match.toForm = Math.max(0, match.toForm - ticks);
  terminal.indicators.tick(ticks > 1);
  updateScores();
}

// Losing more than the limit stops your trading. The timer keeps running, and
// the result comes when it ends.
function overLimit() {
  match.brackets.changed();
  Sound.play("trade", -1);
  updatePosition();
  updateScores();
  if (match.friend) Friend.tell(myScore(), false);
}

const myScore = () => match.me.total(match.price);
// The best of the others, which in a one on one is just the other trader.
const theirScore = () => (match.rivals.length ? Math.max(...match.rivals.map((r) => r.score)) : 0);
// Everyone with their score, highest first.
const ranking = () => [{ name: "You", you: true, score: myScore() }, ...match.rivals].sort((a, b) => b.score - a.score || (a.you ? -1 : 1));
const rankingRows = (rows) => rows.map((r, i) => el("li", { class: r.you ? "you" : "" }, `${i + 1}. ${r.you ? r.name : nameOf(r)}${r.gone ? ", left" : ""}`,
  el("strong", { class: `number ${r.score > 0 ? "gain" : r.score < 0 ? "loss" : ""}` }, money(r.score, true))));

function updateScores() {
  // In a larger evaluation nobody sees anyone else's balance until it's over.
  const hidden = match.high;
  if (hidden) { $("their-pnl").textContent = "Hidden"; $("their-pnl").className = "label"; }
  for (const [id, total] of [["my-pnl", myScore()], ...(hidden ? [] : [["their-pnl", theirScore()]])]) {
    $(id).textContent = money(total, true);
    $(id).className = `number ${total > 0 ? "gain" : total < 0 ? "loss" : ""}`;
  }
  if (match.size > 2 && !match.free) showGroup();
  if (!match.free) showGoals();
  const seconds = Math.max(0, Math.ceil((match.ends - timeNow()) / 1000));
  $("clock").textContent = match.free ? "No timer" : clockText(seconds);
  $("clock").classList.toggle("ending", !match.free && seconds <= 10);
}

const clockText = (seconds) => `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, "0")}` : Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

// Your place in the group, and everyone's score when it's open.
function showGroup() {
  const rows = ranking();
  $("rival-name").textContent = "Best other";
  $("group-place").textContent = `${ordinal(rows.findIndex((r) => r.you) + 1)} of ${rows.length}`;
  if ($("group").open) $("group-list").replaceChildren(...rankingRows(rows));
}
$("group").addEventListener("toggle", () => { if (match?.rivals.length) showGroup(); });

// Where you stand on each rule.
function showGoals() {
  const { me } = match, { terms } = me, { target, trades } = me.rules(match.price);
  const limited = terms.loss !== null, room = limited ? cents(Math.max(0, terms.loss + myScore())) : 0;
  $("goal-loss").hidden = !limited;
  for (const [id, text, done, close] of [
    ["goal-account", `Account ${money(cents(terms.account + myScore()))}`],
    ["goal-target", `Target ${money(terms.target)}`, target],
    ["goal-trades", `Trades ${Math.min(terms.trades, me.trades + (me.position ? 1 : 0))} of ${terms.trades}`, trades],
    ["goal-loss", me.broke ? "Loss limit passed" : `${money(room)} to loss limit`, false, limited && room < terms.loss * 0.3],
  ]) {
    $(id).textContent = text;
    $(id).className = done ? "done" : close ? "close" : "";
  }
}

function timeUp() {
  for (const { bot } of match.rivals) bot?.run(match.ends);
  if (match.end) match.how = `The 60 minutes after ${match.end === "you" ? "you" : match.rivals[0].name} asked to end ran out.`;
  if (!match.friend) { endMatch(); return; }
  // Trading stops, then everyone's final scores are compared.
  match.over = true;
  for (const id of ["buy", "sell", "close", "next-candle"]) $(id).disabled = true;
  $("position").textContent = `Time's up. Waiting for ${match.size > 2 ? "everyone's final scores" : `${match.rivals[0].name}'s final score`}.`;
  Friend.finished(myScore(), match.me.met(match.price));
}

// ---------- Orders ----------

const clampQuantity = (value) => Math.min(MAX_POSITION, Math.max(1, Math.round(Number(value)) || 1));
$("quantity").addEventListener("change", (event) => {
  event.target.value = Layout.data.quantity = clampQuantity(event.target.value);
  Layout.save();
});

function order(side) {
  if (!match || match.over || match.me.broke || match.end === "you") return;
  // Never trade on an old price.
  if (!match.free && (!match.market.ok(Live.now()) || timeNow() >= match.ends)) return;
  if (match.online) { if (match.ok && match.begun && !match.locked) Remote.order(side); return; }
  const { me } = match;
  const before = me.position;
  if (side) me.trade(side * clampQuantity($("quantity").value), match.price);
  else me.flatten(match.price);
  if (me.position !== before) Sound.play("trade", Math.sign(me.position - before));
  match.brackets.changed();
  updatePosition();
  updateScores();
  Running.save();
}

function hideHint() {
  $("order-hint").hidden = true;
  if (match) match.hinted = true;
}
// A stop or target has closed the trade.
function bracketClosed(reason, amount) {
  Sound.play("trade", reason === "target" ? 1 : -1);
  updatePosition(`${reason === "target" ? "Take profit" : "Stop"} hit: ${money(cents(amount), true)}`);
}

function updatePosition(news = "") {
  const { position } = match.me;
  const size = Math.abs(position);
  // Shown with the first trade of each match, until a level has been set.
  $("order-hint").hidden = !position || !!match.hinted;
  if (position && !match.hinted) setTimeout(hideHint, 7000);
  $("position").textContent = match.end === "you" ? "You asked to end, so your balance is final and you can't trade." : match.me.broke ? `You lost more than ${money(match.me.terms.loss)}, so you can't trade any more in this evaluation. Results come when the timer ends.` : news || (match.online && !match.begun ? "Starting in a moment" : position
    ? `${position > 0 ? "Long" : "Short"} ${size} contract${size > 1 ? "s" : ""}${size === MAX_POSITION ? " (the most allowed)" : ""}`
    : "No open trade");
  const stopped = match.me.broke || match.end === "you" || match.over || (match.online && (!match.ok || !match.begun || match.locked));
  $("buy").disabled = stopped || position >= MAX_POSITION;
  $("sell").disabled = stopped || position <= -MAX_POSITION;
  $("close").disabled = !position || (match.online && stopped);
  $("next-candle").disabled = false;
}

$("buy").addEventListener("click", () => order(1));
$("sell").addEventListener("click", () => order(-1));
$("close").addEventListener("click", () => order(0));
document.addEventListener("keydown", (event) => {
  if (!match || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target.closest("input, textarea, select, dialog, .menu")) return;
  const side = { b: 1, s: -1, c: 0 }[event.key.toLowerCase()];
  if (side !== undefined) order(side);
  else if (event.key.toLowerCase() === "p") setPace(match.pace === "live" ? "candle" : "live");
  // Space would press a button that has the focus, so leave it alone there.
  else if (match.free && match.pace === "candle" && (event.key === "ArrowRight" || (event.key === " " && !event.target.closest("button, a, [tabindex]")))) { event.preventDefault(); nextCandle(); }
});

// ---------- Ending ----------

function cleanUp() {
  clearInterval(match.timer);
  cancelAnimationFrame(match.forming);
  if (match.listener) match.market.listeners.delete(match.listener);
  if ($("end-ask").open) $("end-ask").close();
  Sound.stopMusic(1);
  match.brackets.destroy();
  match.terminal.destroy();
  match = null;
}

let finish = null; // the result screen, while it is up
function closeFinish() {
  if (!finish) return;
  finish.destroy();
  finish = null;
  Sound.stopMusic(0.5);
}

// left: you left early.
function endMatch({ left = false } = {}) {
  const { fee, size, high, friend, me, how } = match;
  const { terms } = me, mine = myScore(), theirs = theirScore(), rules = me.rules(match.price), rows = ranking().map((r) => ({ name: r.name, you: r.you, bot: r.bot, gone: r.gone, score: r.score }));
  // The final scores, kept as they are now.
  const rivals = match.rivals.map((r) => ({ name: r.name, bot: !!r.bot, rating: r.rating, score: r.score, met: r.met }));
  const met = !left && me.met(match.price);
  // Only traders who met every rule can stop you passing.
  const passers = rivals.filter((r) => r.met);
  const top = passers.reduce((best, r) => (!best || r.score > best.score ? r : best), null);
  const result = !met ? "Lost" : !top || mine > top.score ? "Won" : mine < top.score ? "Lost" : "Tied";
  // Traders with the same highest profit share a reward.
  const tied = 1 + passers.filter((r) => r.score === mine).length;
  const payout = { Won: terms.reward, Tied: cents(terms.shared / tied), Lost: 0 }[result];
  const { name } = rivals[0];
  if (!friend) Running.clear();
  if (payout) Wallet.change(payout);
  const before = Wallet.read().stats.rating;
  // The rating follows who did better. Meeting the rules beats not meeting them,
  // and otherwise the higher profit does.
  const against = (r) => (left || me.broke ? 0 : met !== r.met ? Number(met) : mine > r.score ? 1 : mine < r.score ? 0 : 0.5);
  const average = (list) => list.reduce((sum, n) => sum + n, 0) / list.length;
  const ahead = average(rivals.map(against));
  Wallet.record({ result, ahead, size, rival: name, rating: average(rivals.map((r) => r.rating ?? 1000)), friend, fee, account: terms.account, mine, theirs, change: payout - fee });
  const { rating, streak } = Wallet.read().stats;
  const points = left ? null : Pass.finished(result === "Won");
  showResult({ result, left, broke: me.broke, terms, mine, theirs, rules, met, top, tied, payout, rival: rivals[0], rows, fee, size, high, friend, how, before, rating, streak, points });
}

// The win or lose screen. top is the best of the others who met the rules.
function showResult({ result, left, broke, terms, mine, theirs, rules, met, top, tied, payout, rival: { name, bot }, rows, fee, size, high, friend, mode, test = false, how, before, rating, streak, points }) {
  const group = size > 2, theyMet = !!top, purse = test ? "test balance" : "wallet"; // test: from the private checkout
  const photo = left || !Look.moving ? null : photograph(match.terminal);
  cleanUp();
  Sound.play({ Won: "win", Lost: "lose", Tied: "choose" }[result]);

  const line = (small, ...words) => el("p", { class: `line${small ? " small" : ""}` }, ...words);
  const other = `${name}${bot ? " (bot)" : ""}`;
  const place = `You finished ${ordinal(rows.findIndex((r) => r.you) + 1)} of ${size} on profit. `;
  const score = left ? line(false, "You left early, so this evaluation isn't passed.")
    : broke ? line(false, `You lost more than the ${money(terms.loss)} limit, so this evaluation isn't passed.`)
    : group ? line(false, "You ", el("strong", {}, money(mine, true)), ". ", place, {
      Won: `${rows[0].you ? "" : "Nobody above you met the rules. "}Your ${money(payout)} reward is in your ${purse}.`,
      Tied: `${tied} of you met every rule with the same highest profit, so you share a ${money(terms.shared)} reward. ${money(payout)} is in your ${purse}.`,
      Lost: top ? `${nameOf(top)} passed with ${money(top.score, true)}.` : "Nobody met every rule, so nobody passed.",
    }[result])
    : line(false, "You ", el("strong", {}, money(mine, true)), `, ${other} `, el("strong", {}, money(theirs, true)), ". ",
      { Won: `${theyMet ? "" : `${name} didn't meet the rules. `}Your ${money(payout)} reward is in your ${purse}.`, Tied: `You both met every rule with the same result, so you share the reward. ${money(payout)} is in your ${purse}.`, Lost: met ? `You met every rule, and ${name} finished ahead.` : "" }[result]);
  // The report: which rules were met.
  const report = left ? null : el("ul", { class: "report" }, ...[
    [rules.target, `${money(terms.target)} target`], ...(terms.loss === null ? [] : [[rules.loss, "Loss limit"]]), [rules.trades, `${terms.trades} ${terms.trades === 1 ? "trade" : "trades"}`], ...(met && theyMet ? [[result === "Won", group ? "Highest profit" : `Finished ahead of ${name}`]] : []),
  ].map(([good, text]) => el("li", { class: good ? "good" : "bad" }, el("span", { class: "visually-hidden" }, good ? "Met: " : "Not met: "), text)));
  const everyone = group ? el("details", { class: "everyone" }, el("summary", {}, "Everyone's results"), el("ol", {}, ...rankingRows(rows))) : null;
  const moved = rating - before;
  const record = line(true, [how, result === "Won" && streak > 1 ? `${streak} passed in a row.` : "",
    friend || rating === null ? "" : `Rating ${rating} (${moved > 0 ? "+" : ""}${moved}).`].filter(Boolean).join(" "));
  const earned = points && pointsEarned(points, wearUnlocked);

  meetRival();
  const afford = (test ? Online.account.cash.balance : Wallet.read().balance) >= fee;
  const short = !high && !afford;
  const again = el("button", { type: "button", class: "button red again", ...(short ? { "data-short": "yes" } : {}), onclick: () => {
    if (Online.on && !high && afford) { if (friend && left) { closeFinish(); openRoom(""); } else Remote.again(mode, { fee, size, test }); return; }
    if (friend && afford && Friend.host) { Friend.again(); return; } // starts once everyone has said yes
    closeFinish();
    if (high) openRoom("#larger"); // every larger fee is agreed again first
    else if (!afford) location.href = test ? "checkout.html" : "wallet.html";
    else if (friend) openRoom("");
    else enter({ fee, size });
  } }, short ? (test ? "Add test money" : Online.live ? "Add money" : "Add demo credits") : friend && left ? "Choose an evaluation" : "New evaluation");
  if (!high && afford && !(friend && left)) again.append(el("small", {}, `${money(fee)} ${test ? "test " : ""}fee, ${money(terms.reward)} to your ${purse} if you pass`));
  const content = el("div", {}, score, report, everyone, record, earned?.box, el("div", { class: "finish-go" }, again, el("p", { class: "line small", id: "friend-news", role: "status" }), el("div", { class: "ways" },
    high ? null : el("button", { type: "button", onclick: () => { if (test) { location.href = "checkout.html"; return; } Friend.end(); closeFinish(); openRoom(""); } }, "Change the evaluation"),
    el("a", { href: "index.html#menu" }, "Menu"))));

  showOnly("result");
  finish = new Finish($("result"), {
    result, photo, content, calm: left,
    title: { Won: "Passed", Lost: "Try Again", Tied: "It's a Tie" }[result],
    ready() {
      again.focus({ preventScroll: true });
      earned?.run();
      // The theme's music comes back quietly once the fanfare is over.
      if (Sound.data.music && Sound.data.inMatch) setTimeout(() => { if (finish) Sound.startMusic(0, { quiet: true }); }, 1800);
    },
  });
}
$("result").addEventListener("pointerdown", () => finish?.skip());

// Puts on something just unlocked, and says so.
function wearUnlocked(tier) {
  if (tier.theme) {
    wearTheme(tier.theme);
    showPageScene();
    if (koi) koi.canvas.hidden = tier.theme !== "ink";
    return el("span", {}, "It's on for your next evaluation.");
  }
  return el("span", {}, Profile.badges.includes(tier.badge) || Profile.wear(tier.badge) ? "You're wearing it." : "Your 3 badge slots are full. Swap one in your profile on the menu.");
}
// Ending a larger evaluation before the session does. Whoever asks can't trade
// again. It ends when the other trader accepts, or 60 minutes later.
const Ending = {
  step: "", // what the window is asking: "sure", "certain" or "accept"
  ask(step) {
    if (!match?.high || match.over) return;
    this.step = step;
    const limit = clockTime(Math.min(timeNow() + END_WAIT, match.ends)), other = match.rivals[0].name;
    const [title, text, yes] = {
      sure: ["Ask to end this evaluation?", `You won't be able to trade again in it. Your open trade closes at the price at that moment, and your balance stays as it is. ${other} then has until ${limit} to keep trading, or can accept and end it sooner.`, "Continue"],
      certain: ["Are you sure?", `Your balance will be final at about ${money(myScore(), true)}. You can't undo this.`, "Yes, stop trading and ask to end"],
      accept: ["End the evaluation now?", `${other} has asked to end. If you accept, your open trade closes, and both balances are compared straight away. You can't undo this.`, "Yes, end it now"],
    }[step];
    $("end-title").textContent = title;
    $("end-text").textContent = text;
    $("end-yes").textContent = yes;
    $("end-no").textContent = step === "accept" ? "Keep trading" : "Cancel";
    if (!$("end-ask").open) $("end-ask").showModal();
    $("end-no").focus(); // so a second press of Enter can't confirm by accident
  },
  yes() {
    const now = timeNow();
    if (this.step === "sure") { this.ask("certain"); return; }
    $("end-ask").close();
    if (!match?.high || match.over || now >= match.ends || !match.market.ok(Live.now())) return;
    if (match.online) { Remote.end(this.step); return; }
    match.me.flatten(match.price);
    match.brackets.changed();
    if (this.step === "accept") { if (match.end === "them") this.agreed(); return; }
    if (match.end) return;
    this.begin("you");
  },
  // Starts the other trader's 60 minutes, or what's left of the session.
  begin(who) {
    match.end = who;
    match.ends = Math.min(match.ends, Live.now() + END_WAIT);
    Sound.play("choose");
    updatePosition();
    updateScores();
    this.show();
    Running.save();
  },
  agreed() {
    match.ends = Live.now();
    match.rivals[0].bot.run(match.ends);
    match.how = "You both agreed to end early.";
    endMatch();
  },
  show() {
    const { high, end } = match, other = match.rivals[0] && nameOf(match.rivals[0]);
    $("end-early").hidden = !high || !!end;
    $("end-bar").hidden = !end;
    $("end-accept").hidden = end !== "them";
    if (!end) return;
    const until = clockTime(match.ends);
    $("end-news").textContent = end === "you" ? `You asked to end. ${other} can keep trading until ${until}, or accept sooner.`
      : `${other} asked to end and has stopped trading. You can keep trading until ${until}, or accept now.`;
  },
  // What a practice bot does about it, every 5 seconds.
  bots(now) {
    if (now - (match.thought ?? 0) < 5000 || now >= match.ends) return;
    match.thought = now;
    const { bot } = match.rivals[0], stop = () => { bot.flatten(bot.price); bot.locked = true; };
    if (match.end === "you") { if (Math.random() < (bot.passed ? 0.2 : 0.0007)) { stop(); this.agreed(); } } else if (!match.end && bot.passed && Math.random() < 0.004) { stop(); this.begin("them"); }
  },
};
$("end-early").addEventListener("click", () => Ending.ask("sure"));
$("end-accept").addEventListener("click", () => Ending.ask("accept"));
$("end-yes").addEventListener("click", () => Ending.yes());
$("end-no").addEventListener("click", () => $("end-ask").close());

// Goes back to the lobby, or to the larger evaluations.
function openRoom(hash) {
  history.replaceState(null, "", hash || location.pathname);
  showRoom();
}

// What the page shows, from its address: the lobby, the larger evaluations or a
// friend's invite. Nobody starts without an account.
function showRoom() {
  if (match) return;
  closeFinish();
  Larger.close();
  if (!OPEN) { showClosed(); return; }
  if (Account.open) Live.start();
  const code = location.hash.match(/^#friend=([a-z0-9]{6,40})$/)?.[1];
  if (!Account.open) { showOnly("sign-in"); SignIn.show(!!code); return; }
  if (Online.on) { Remote.open(); return; }
  if (Running.read()) { Running.resume(); return; }
  if (code) Friend.visit(code);
  else if (location.hash === "#larger") Larger.open();
  else showOnly(Friend.code ? "friend-room" : "lobby");
}
// While evaluations are closed there's only the practice chart, and logging in.
function showClosed() {
  Running.clear(); // one left over from before they closed
  if (location.hash === "#log-in" && !Account.open) { showOnly("sign-in"); SignIn.show(false); return; }
  if (location.hash) history.replaceState(null, "", location.pathname);
  $("closed-log-in").hidden = Account.open;
  showOnly("closed");
}
addEventListener("hashchange", showRoom);
document.addEventListener("DOMContentLoaded", showRoom); // once every script has run

$("leave").addEventListener("click", () => {
  if (match.free) { cleanUp(); if (Online.on || !OPEN) showRoom(); else showOnly("lobby"); return; }
  const button = $("leave");
  if (button.dataset.sure && match.online) { Remote.leave(); return; }
  if (button.dataset.sure) { Friend.leave(); endMatch({ left: true }); return; }
  // Ask for a second click, because the fee isn't returned.
  button.dataset.sure = "yes";
  button.textContent = "Leave without passing?";
  setTimeout(() => { delete button.dataset.sure; if (match && !match.free) button.textContent = "Leave"; }, 3000);
});
window.addEventListener("beforeunload", (event) => {
  if (match?.friend) event.preventDefault(); // "Leave site?". Your own evaluations carry on when you come back
});
