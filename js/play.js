// The Play page: lobby, match clock, orders and result.
const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("stakes", "stake", STAKES, Layout.data.stake, (v) => `$${v}`);
$("stakes").insertAdjacentHTML("beforeend", '<a href="#high-stakes">Over $100</a>');
addChoices("paces", "pace", Object.keys(PACES), Layout.data.pace, (v) => PACES[v]);
// The usual length for a pace, from Settings.
const usualLength = (pace) => (pace === "candle" ? Layout.data.candles : Layout.data.minutes);
function showPace() {
  const pace = $("lobby-form").elements.pace.value;
  addChoices("lengths", "length", lengthsFor(pace), usualLength(pace), (v) => lengthText(pace, v));
  $("pace-note").textContent = pace === "candle"
    ? "No clock. The next candle comes when you click for it."
    : "The market runs by itself, against the clock.";
}
$("paces").addEventListener("change", showPace);
showPace();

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
  for (const section of ["lobby", "high-room", "match", "result"]) $(section).hidden = section !== id;
  // The result covers the whole window, so the page behind it holds still.
  document.body.classList.toggle("trading", id === "match" || id === "result");
  restKoi();
  scrollTo(0, 0);
}

// ---------- Lobby ----------

let rival = null;
// Picks someone near your rating, so most matches are worth a fair amount.
function meetRival() {
  const { rating } = Wallet.read().stats;
  const near = [...RIVALS].sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating)).slice(0, 5);
  const others = near.filter((r) => r !== rival);
  rival = others[Math.floor(Math.random() * others.length)];
  $("rival-line").textContent = `${rival.name} is waiting. Rating ${rival.rating}, yours ${rating}. This is practice, so they're a bot and the money is pretend.`;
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
  const stake = Number(form.get("stake"));
  enter({ stake, pace: form.get("pace"), length: Number(form.get("length")) });
});
$("free-chart").addEventListener("click", () => { if (chartReady()) start({ pace: $("lobby-form").elements.pace.value }); });

// Takes the stake and starts, or says why it can't.
function enter(terms) {
  if (Wallet.read().balance < terms.stake) {
    showOnly("lobby");
    $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller stake, or add more on the Wallet page.";
    return;
  }
  Wallet.change(-terms.stake);
  start(terms);
}

// Without a length it is a free chart: no end, no bot and nothing at stake.
function start({ stake = 0, pace = "live", length = 0, high = false }) {
  const now = Date.now();
  const market = new Market(crypto.getRandomValues(new Uint32Array(1))[0]);
  const byCandle = pace === "candle";
  match = {
    market, stake, high, pace, length, byCandle, free: !length, me: new Trader(), bot: new Bot(),
    started: now, ends: now + length * 60000, played: 0, goal: 0,
    totalTicks: !length ? Infinity : byCandle ? length * CANDLE_TICKS : (length * 60000) / TICK_MS,
  };
  // Candle matches move a minute at a time, so show minute candles. The
  // timeframe you normally use is put back afterwards.
  match.usualFrame = Layout.data.timeframe;
  if (byCandle) Layout.data.timeframe = "1m";
  showOnly("match");
  match.terminal = new Terminal($("match"), market);
  match.brackets = new Brackets(match.terminal.view, $("match").querySelector(".chart-area"), {
    trader: match.me, market, flatten: (price) => match.me.flatten(price), closed: bracketClosed, placed: hideHint,
  });
  match.rival = rival;
  $("next-candle").hidden = !byCandle;
  $("match").classList.toggle("by-candle", byCandle);
  Finish.prepare(Look.data.theme);
  $("rival-name").textContent = `${rival.name} (bot)`;
  Sound.play("choose");
  matchMusic();
  $("bot-score").hidden = match.free;
  $("leave").textContent = match.free ? "Exit" : "Leave";
  $("chart-badge").textContent = match.free ? "No timer" : high ? `Practice, ${money(stake * 2)} pot` : "Practice";
  $("quantity").value = clampQuantity(Layout.data.quantity);
  updatePosition();
  updateScores();
  if (!byCandle) match.timer = setInterval(step, TICK_MS);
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

// Live: lets the market catch up with the clock.
function step() {
  // Browsers slow down background tabs, so catch up using the real clock.
  let due = Math.floor((Date.now() - match.started) / TICK_MS);
  if (match.free && due - match.played > 1500) {
    // A free chart left in the background just carries on from where it was.
    match.started += (due - match.played) * TICK_MS;
    due = match.played;
  }
  advance(Math.min(match.totalTicks, due) - match.played);
}

// Candle by candle: asks for the next one. It forms quickly, tick by tick, so
// stops and targets inside it are still reached in the right order.
function nextCandle() {
  if (!match?.byCandle) return;
  if (match.goal > match.played && !advance(match.goal - match.played)) return; // finish the one before
  match.goal = Math.min(match.totalTicks, match.played + CANDLE_TICKS);
  cancelAnimationFrame(match.forming);
  if (!Look.moving) { advance(match.goal - match.played); return; }
  const form = () => {
    if (!match || match.played >= match.goal) return;
    if (advance(Math.min(5, match.goal - match.played))) match.forming = requestAnimationFrame(form);
  };
  form();
}
$("next-candle").addEventListener("click", nextCandle);

// Moves the market on. Returns false if that ended the match.
function advance(ticks) {
  const { market, bot, terminal, brackets } = match;
  for (let i = 0; i < ticks; i++) {
    terminal.tick(market.tick());
    brackets.check();
    if (!match.free) bot.think(market);
    match.played++;
  }
  if (ticks > 0) terminal.indicators.tick(ticks > 1);
  updateScores();
  if (match.played < match.totalTicks) return true;
  endMatch();
  return false;
}

function updateScores() {
  const { market, me, bot } = match;
  for (const [id, trader] of [["my-pnl", me], ["their-pnl", bot]]) {
    const total = Math.round(trader.total(market.price));
    $(id).textContent = money(total, true);
    $(id).className = `number ${total > 0 ? "gain" : total < 0 ? "loss" : ""}`;
  }
  if (match.byCandle) {
    const left = Math.ceil((match.totalTicks - match.played) / CANDLE_TICKS);
    if (match.free) $("clock").textContent = "No limit";
    else $("clock").replaceChildren(`${left} `, el("span", { class: "wide" }, left === 1 ? "candle " : "candles "), "left");
    $("clock").classList.toggle("ending", left <= 3);
    return;
  }
  const seconds = Math.max(0, Math.ceil((match.ends - Date.now()) / 1000));
  $("clock").textContent = match.free ? "No timer" : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  $("clock").classList.toggle("ending", !match.free && seconds <= 10);
}

// ---------- Orders ----------

const clampQuantity = (value) => Math.min(MAX_POSITION, Math.max(1, Math.round(Number(value)) || 1));
$("quantity").addEventListener("change", (event) => {
  event.target.value = Layout.data.quantity = clampQuantity(event.target.value);
  Layout.save();
});

function order(side) {
  if (!match) return;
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
  updatePosition(`${reason === "target" ? "Take profit" : "Stop"} hit: ${money(Math.round(amount), true)}`);
}

function updatePosition(news = "") {
  const { position } = match.me;
  const size = Math.abs(position);
  // Shown with the first trade of each match, until a level has been set.
  $("order-hint").hidden = !position || !!match.hinted;
  if (position && !match.hinted) setTimeout(hideHint, 7000);
  $("position").textContent = news || (position
    ? `${position > 0 ? "Long" : "Short"} ${size} contract${size > 1 ? "s" : ""}${size === MAX_POSITION ? " (the most allowed)" : ""}`
    : "No open trade");
  $("buy").disabled = position >= MAX_POSITION;
  $("sell").disabled = position <= -MAX_POSITION;
  $("close").disabled = !position;
}

$("buy").addEventListener("click", () => order(1));
$("sell").addEventListener("click", () => order(-1));
$("close").addEventListener("click", () => order(0));
document.addEventListener("keydown", (event) => {
  if (!match || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target.closest("input, textarea, select, dialog, .menu")) return;
  const side = { b: 1, s: -1, c: 0 }[event.key.toLowerCase()];
  if (side !== undefined) order(side);
  // Space would press a button that has the focus, so leave it alone there.
  else if (match.byCandle && (event.key === "ArrowRight" || (event.key === " " && !event.target.closest("button, a, [tabindex]")))) { event.preventDefault(); nextCandle(); }
});

// ---------- Ending ----------

function cleanUp() {
  clearInterval(match.timer);
  cancelAnimationFrame(match.forming);
  Sound.stopMusic(1);
  match.brackets.destroy();
  match.terminal.destroy();
  if (match.byCandle && Layout.data.timeframe === "1m") { Layout.data.timeframe = match.usualFrame; Layout.save(); }
  match = null;
}

let finish = null; // the win or lose screen, while it is up
function closeFinish() {
  finish?.destroy();
  finish = null;
  Sound.stopMusic(0.5);
}

function endMatch(left = false) {
  const { me, bot, market, stake, high, pace, length } = match;
  const mine = Math.round(me.total(market.price));
  const theirs = Math.round(bot.total(market.price));
  const result = left || mine < theirs ? "Lost" : mine > theirs ? "Won" : "Tied";
  const payout = { Won: stake * 2, Tied: stake, Lost: 0 }[result];
  if (payout) Wallet.change(payout);
  const foe = match.rival.name;
  const before = Wallet.read().stats.rating;
  Wallet.record({ result, rival: foe, stake, mine, theirs, change: payout - stake });
  const { rating, streak } = Wallet.read().stats;
  const points = left ? null : Pass.finished(result === "Won");
  const photo = left || !Look.moving ? null : photograph(match.terminal);
  cleanUp();
  Sound.play({ Won: "win", Lost: "lose", Tied: "choose" }[result]);

  const line = (small, ...words) => el("p", { class: `line${small ? " small" : ""}` }, ...words);
  const score = left ? line(false, "You left early, so your ", el("strong", {}, money(stake)), ` goes to ${foe}.`)
    : line(false, "You ", el("strong", {}, money(mine, true)), `, ${foe} (bot) `, el("strong", {}, money(theirs, true)), ". ",
      { Won: `You take the ${money(stake * 2)} pot.`, Lost: `Your ${money(stake)} goes to ${foe}.`, Tied: `Your ${money(stake)} comes back to you.` }[result]);
  const moved = rating - before;
  const record = line(true, [
    result === "Won" && streak > 1 ? `${streak} wins in a row.` : result === "Lost" && !left ? `${money(theirs - mine)} more and it was yours.` : "",
    `Rating ${rating} (${moved > 0 ? "+" : ""}${moved}).`].filter(Boolean).join(" "));
  const earned = points && pointsEarned(points, wearUnlocked);

  meetRival();
  const afford = Wallet.read().balance >= stake;
  const again = el("button", { type: "button", class: "button red again", onclick: () => {
    closeFinish();
    if (high) openRoom("#high-stakes"); // every high stake is agreed again first
    else if (afford) enter({ stake, pace, length });
    else location.href = "wallet.html";
  } }, high || afford ? "Play again" : "Add demo credits");
  if (!high && afford) again.append(el("small", {}, `${money(stake)}, ${lengthText(pace, length)}, against ${rival.name}`));
  const content = el("div", {}, score, record, earned?.box, el("div", { class: "finish-go" }, again, el("div", { class: "ways" },
    high ? null : el("button", { type: "button", onclick: () => { closeFinish(); openRoom(""); } }, "Change the match"),
    el("a", { href: "index.html#menu" }, "Menu"))));

  showOnly("result");
  finish = new Finish($("result"), {
    result, photo, content, calm: left,
    title: { Won: "You Win", Lost: "Try Again", Tied: "It's a Tie" }[result],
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
    return el("span", {}, "It's on for your next match.");
  }
  return el("span", {}, Profile.badges.includes(tier.badge) || Profile.wear(tier.badge) ? "You're wearing it." : "Your 3 badge slots are full. Swap one in your profile on the menu.");
}
// Goes back to the lobby, or to the high stakes room.
function openRoom(hash) {
  history.replaceState(null, "", hash || location.pathname);
  showRoom();
}

$("leave").addEventListener("click", () => {
  if (match.free) { cleanUp(); showOnly("lobby"); return; }
  const button = $("leave");
  if (button.dataset.sure) { endMatch(true); return; }
  // Ask for a second click, because leaving loses the stake.
  button.dataset.sure = "yes";
  button.textContent = `Lose ${money(match.stake)} and leave?`;
  setTimeout(() => { delete button.dataset.sure; if (match && !match.free) button.textContent = "Leave"; }, 3000);
});
window.addEventListener("beforeunload", (event) => {
  if (match && !match.free) event.preventDefault(); // "Leave site?" while a stake is in play
});
