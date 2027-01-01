// The Trade page: choosing an evaluation, its clock, orders and the result.
const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("fees", "fee", FEES, Layout.data.fee, (v) => `$${v}`);
$("fees").insertAdjacentHTML("beforeend", '<a href="#larger">Over $100</a>');
// Writes an evaluation's numbers into the spots for them inside a box.
function fillTerms(box, fee) {
  const { account, target, loss, trades, point, payout, reward } = evaluationFor(fee);
  const words = { account: money(account), target: `${money(target)} (5%)`, loss: money(loss), trades: `At least ${trades}`, point: money(point), reward: `${money(reward)} (${SHARE * 100}% of ${money(payout)})` };
  for (const spot of box.querySelectorAll("[data-rule]")) spot.textContent = words[spot.dataset.rule];
}
// What the chosen evaluation costs and takes, before anyone buys it.
function showTerms() {
  const fee = Number(new FormData($("lobby-form")).get("fee"));
  fillTerms($("lobby-form"), fee);
  $("buy-evaluation").textContent = `Buy for ${money(fee)} and start`;
}
$("fees").addEventListener("change", showTerms);
showTerms();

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
  for (const section of ["sign-in", "lobby", "high-room", "friend-room", "match", "result"]) $(section).hidden = section !== id;
  // The result covers the whole window, so the page behind it holds still.
  document.body.classList.toggle("trading", id === "match" || id === "result");
  restKoi();
  scrollTo(0, 0);
}

// ---------- Lobby ----------

let rival = null;
// Picks someone near your rating, so most evaluations are a fair comparison.
function meetRival() {
  const { rating } = Wallet.read().stats;
  const near = [...RIVALS].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 5);
  const others = near.filter((r) => r !== rival);
  rival = others[Math.floor(Math.random() * others.length)];
  $("rival-line").textContent = `You'll be compared with ${rival.name}, who trades the same chart. Their rating is ${rival.rating}, and yours is ${rating}. This is practice, so they're a bot and the credits are pretend.`;
}
meetRival();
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
  enter({ fee });
});
$("free-chart").addEventListener("click", () => { if (chartReady()) start({ free: true }); });

// Charges the fee and starts, or says why it can't.
function enter(terms) {
  if (Wallet.read().balance < terms.fee) {
    showOnly("lobby");
    $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller evaluation, or add more on the Wallet page.";
    return;
  }
  Wallet.change(-terms.fee);
  start(terms);
}

// free: no clock, no rival, no fee and no rules. friend: the other trader is a
// person, connected by friends.js, and their chart has the same seed.
function start({ fee = 0, high = false, free = false, friend = null, seed = crypto.getRandomValues(new Uint32Array(1))[0] }) {
  closeFinish();
  const now = Date.now(), terms = free ? null : evaluationFor(fee);
  const market = new Market(seed);
  match = {
    market, fee, high, free, friend, me: new Trader(terms), bot: free || friend ? null : new Bot(seed, terms),
    started: now, ends: free ? Infinity : now + MATCH_SECONDS * 1000,
    pace: Layout.data.pace, liveFrom: now, liveTicks: 0, // when the live market last began, and how far it has come since
    toForm: 0, // how much of the candle you asked for is still to come
    over: false, // the clock has run out, and a friend's last score is on its way
  };
  showOnly("match");
  match.terminal = new Terminal($("match"), market);
  match.brackets = new Brackets(match.terminal.view, $("match").querySelector(".chart-area"), {
    trader: match.me, market, flatten: (price) => match.me.flatten(price), closed: bracketClosed, placed: hideHint,
  });
  match.rival = friend ?? { name: rival.name, bot: true };
  showPace();
  Finish.prepare(Look.data.theme);
  $("rival-name").textContent = match.rival.bot ? `${match.rival.name} (bot)` : match.rival.name;
  Sound.play("choose");
  matchMusic();
  $("bot-score").hidden = $("goals").hidden = free;
  $("leave").textContent = free ? "Exit" : "Leave";
  $("chart-badge").textContent = free ? "No timer" : `${money(fee)} evaluation, demo credits`;
  $("quantity").value = clampQuantity(Layout.data.quantity);
  updatePosition();
  updateScores();
  match.timer = setInterval(step, 200);
}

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

// Keeps everything up with the clock. Browsers slow down background tabs, so
// this goes by the real time, not by how often it runs.
function step() {
  if (match.over) return;
  const now = Math.min(Date.now(), match.ends);
  if (match.pace === "live") {
    let due = Math.floor((now - match.liveFrom) / TICK_MS) - match.liveTicks;
    if (match.free && due > 750) {
      // A free chart left in the background just carries on from where it was.
      match.liveFrom += due * TICK_MS;
      due = 0;
    }
    match.liveTicks += due;
    advance(due);
  }
  match.bot?.run(now - match.started);
  updateScores();
  if (match.friend) Friend.score(myScore());
  if (now >= match.ends) timeUp();
}

// Switches between live and candle by candle. The clock doesn't stop for it.
function setPace(pace) {
  if (!match || match.over || pace === match.pace) return;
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
  if (!match || match.over || match.pace !== "candle") return;
  advance(match.toForm); // finish the one before
  const size = Math.min(LONGEST_STEP, new Map(TIMEFRAMES).get(Layout.data.timeframe));
  match.toForm = size - (match.market.time % size);
  cancelAnimationFrame(match.forming);
  if (!Look.moving) { advance(match.toForm); return; }
  const each = Math.ceil(match.toForm / 12);
  const form = () => {
    if (!match || match.over || !match.toForm) return;
    advance(Math.min(each, match.toForm));
    match.forming = requestAnimationFrame(form);
  };
  form();
}
$("next-candle").addEventListener("click", nextCandle);

// Moves your market on.
function advance(ticks) {
  if (ticks <= 0) return;
  const { market, terminal, brackets } = match;
  for (let i = 0; i < ticks; i++) {
    terminal.tick(market.tick());
    brackets.check();
    if (!match.free && match.me.checkLimit(market.price)) overLimit();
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

const myScore = () => match.me.total(match.market.price);
const theirScore = () => (match.friend ? Friend.theirs : match.bot?.score ?? 0);

function updateScores() {
  for (const [id, total] of [["my-pnl", myScore()], ["their-pnl", theirScore()]]) {
    $(id).textContent = money(total, true);
    $(id).className = `number ${total > 0 ? "gain" : total < 0 ? "loss" : ""}`;
  }
  if (!match.free) showGoals();
  const seconds = Math.max(0, Math.ceil((match.ends - Date.now()) / 1000));
  $("clock").textContent = match.free ? "No timer" : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  $("clock").classList.toggle("ending", !match.free && seconds <= 10);
}

// Where you stand on each rule.
function showGoals() {
  const { me, market } = match, { terms } = me, { target, trades } = me.rules(market.price);
  const room = cents(Math.max(0, terms.loss + myScore()));
  for (const [id, text, done, close] of [
    ["goal-account", `Account ${money(cents(terms.account + myScore()))}`],
    ["goal-target", `Target ${money(terms.target)}`, target],
    ["goal-trades", `Trades ${Math.min(terms.trades, me.trades + (me.position ? 1 : 0))} of ${terms.trades}`, trades],
    ["goal-loss", me.broke ? "Loss limit passed" : `${money(room)} to loss limit`, false, room < terms.loss * 0.3],
  ]) {
    $(id).textContent = text;
    $(id).className = done ? "done" : close ? "close" : "";
  }
}

function timeUp() {
  if (!match.friend) { endMatch(); return; }
  // Trading stops for both, then the two final scores are compared.
  match.over = true;
  for (const id of ["buy", "sell", "close", "next-candle"]) $(id).disabled = true;
  $("position").textContent = `Time's up. Waiting for ${match.friend.name}'s final score.`;
  Friend.finished(myScore(), match.me.met(match.market.price));
}

// ---------- Orders ----------

const clampQuantity = (value) => Math.min(MAX_POSITION, Math.max(1, Math.round(Number(value)) || 1));
$("quantity").addEventListener("change", (event) => {
  event.target.value = Layout.data.quantity = clampQuantity(event.target.value);
  Layout.save();
});

function order(side) {
  if (!match || match.over || match.me.broke) return;
  const { me, market } = match;
  const before = me.position;
  if (side) me.trade(side * clampQuantity($("quantity").value), market.price);
  else me.flatten(market.price);
  if (me.position !== before) Sound.play("trade", Math.sign(me.position - before));
  match.brackets.changed();
  updatePosition();
  updateScores();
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
  $("position").textContent = match.me.broke ? `You lost more than ${money(match.me.terms.loss)}, so you can't trade any more in this evaluation. Results come when the timer ends.` : news || (position
    ? `${position > 0 ? "Long" : "Short"} ${size} contract${size > 1 ? "s" : ""}${size === MAX_POSITION ? " (the most allowed)" : ""}`
    : "No open trade");
  $("buy").disabled = match.me.broke || position >= MAX_POSITION;
  $("sell").disabled = match.me.broke || position <= -MAX_POSITION;
  $("close").disabled = !position;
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
  else if (match.pace === "candle" && (event.key === "ArrowRight" || (event.key === " " && !event.target.closest("button, a, [tabindex]")))) { event.preventDefault(); nextCandle(); }
});

// ---------- Ending ----------

function cleanUp() {
  clearInterval(match.timer);
  cancelAnimationFrame(match.forming);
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
  const { fee, high, friend, me, market } = match, { name, bot } = match.rival;
  const { terms } = me, mine = myScore(), theirs = theirScore(), rules = me.rules(market.price);
  const met = !left && me.met(market.price), theyMet = friend ? Friend.theyMet : match.bot.passed;
  const result = !met ? "Lost" : !theyMet || mine > theirs ? "Won" : mine < theirs ? "Lost" : "Tied";
  const payout = { Won: terms.reward, Tied: fee, Lost: 0 }[result];
  if (payout) Wallet.change(payout);
  const before = Wallet.read().stats.rating;
  // The rating follows who did better. Meeting the rules beats not meeting them,
  // and otherwise the higher profit does.
  const ahead = left || me.broke ? 0 : met !== theyMet ? Number(met) : mine > theirs ? 1 : mine < theirs ? 0 : 0.5;
  Wallet.record({ result, ahead, rival: name, friend: !bot, fee, account: terms.account, mine, theirs, change: payout - fee });
  const { rating, streak } = Wallet.read().stats;
  const points = left ? null : Pass.finished(result === "Won");
  const photo = left || !Look.moving ? null : photograph(match.terminal);
  cleanUp();
  Sound.play({ Won: "win", Lost: "lose", Tied: "choose" }[result]);

  const line = (small, ...words) => el("p", { class: `line${small ? " small" : ""}` }, ...words);
  const other = `${name}${bot ? " (bot)" : ""}`;
  const score = left ? line(false, "You left early, so this evaluation isn't passed.")
    : me.broke ? line(false, `You lost more than the ${money(terms.loss)} limit, so this evaluation isn't passed.`)
    : line(false, "You ", el("strong", {}, money(mine, true)), `, ${other} `, el("strong", {}, money(theirs, true)), ". ",
      { Won: `${theyMet ? "" : `${name} didn't meet the rules. `}${money(payout)} is in your wallet, ${SHARE * 100}% of the ${money(terms.payout)} payout.`, Tied: `You both met every rule with the same result, so your ${money(fee)} fee is back.`, Lost: met ? `You met every rule, and ${name} finished ahead.` : "" }[result]);
  // The report: which rules were met.
  const report = left ? null : el("ul", { class: "report" }, ...[
    [rules.target, `${money(terms.target)} target`], [rules.loss, "Loss limit"], [rules.trades, `${terms.trades} trades`], ...(met && theyMet ? [[result === "Won", `Finished ahead of ${name}`]] : []),
  ].map(([good, text]) => el("li", { class: good ? "good" : "bad" }, el("span", { class: "visually-hidden" }, good ? "Met: " : "Not met: "), text)));
  const moved = rating - before;
  const record = line(true, [result === "Won" && streak > 1 ? `${streak} passed in a row.` : "",
    friend ? "" : `Rating ${rating} (${moved > 0 ? "+" : ""}${moved}).`].filter(Boolean).join(" "));
  const earned = points && pointsEarned(points, wearUnlocked);

  meetRival();
  const afford = Wallet.read().balance >= fee;
  const short = !high && !afford;
  const again = el("button", { type: "button", class: "button red again", "data-short": short || null, onclick: () => {
    if (friend && afford && Friend.conn) { Friend.again(); return; } // starts once you have both said yes
    closeFinish();
    if (high) openRoom("#larger"); // every larger fee is agreed again first
    else if (!afford) location.href = "wallet.html";
    else if (friend) openRoom("");
    else enter({ fee });
  } }, short ? "Add demo credits" : friend && left ? "Choose an evaluation" : "New evaluation");
  if (!high && afford && !(friend && left)) again.append(el("small", {}, `${money(fee)} fee, ${money(terms.reward)} to your wallet if you pass`));
  const content = el("div", {}, score, report, record, earned?.box, el("div", { class: "finish-go" }, again, el("p", { class: "line small", id: "friend-news", role: "status" }), el("div", { class: "ways" },
    high ? null : el("button", { type: "button", onclick: () => { Friend.end(); closeFinish(); openRoom(""); } }, "Change the evaluation"),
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
  const code = location.hash.match(/^#friend=([a-z0-9]{6,40})$/)?.[1];
  if (!Account.open) { showOnly("sign-in"); SignIn.show(!!code); return; }
  if (code) Friend.visit(code);
  else if (location.hash === "#larger") Larger.open();
  else showOnly(Friend.code ? "friend-room" : "lobby");
}
addEventListener("hashchange", showRoom);
document.addEventListener("DOMContentLoaded", showRoom); // once every script has run

$("leave").addEventListener("click", () => {
  if (match.free) { cleanUp(); showOnly("lobby"); return; }
  const button = $("leave");
  if (button.dataset.sure) { Friend.leave(); endMatch({ left: true }); return; }
  // Ask for a second click, because the fee isn't returned.
  button.dataset.sure = "yes";
  button.textContent = "Leave without passing?";
  setTimeout(() => { delete button.dataset.sure; if (match && !match.free) button.textContent = "Leave"; }, 3000);
});
window.addEventListener("beforeunload", (event) => {
  if (match && !match.free) event.preventDefault(); // "Leave site?" during an evaluation
});
