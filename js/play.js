// The Play page: lobby, match clock, orders and result.
const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("stakes", "stake", STAKES, Layout.data.stake, (v) => `$${v}`);
$("stakes").insertAdjacentHTML("beforeend", '<a href="#high-stakes">Over $100</a>');
addChoices("lengths", "length", LENGTHS, Layout.data.minutes, (v) => `${v} min`);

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
  document.body.classList.toggle("trading", id === "match");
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
  if (Wallet.read().balance < stake) {
    $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller stake, or add more on the Wallet page.";
    return;
  }
  Wallet.change(-stake);
  start(stake, Number(form.get("length")));
});
$("free-chart").addEventListener("click", () => { if (chartReady()) start(0, 0); });

// A length of 0 means a free chart: no timer, no bot and nothing at stake.
function start(stake, minutes, high = false) {
  const now = Date.now();
  const market = new Market(crypto.getRandomValues(new Uint32Array(1))[0]);
  match = {
    market, stake, high, free: !minutes, me: new Trader(), bot: new Bot(),
    started: now, ends: now + minutes * 60000, played: 0,
    totalTicks: minutes ? (minutes * 60000) / TICK_MS : Infinity,
  };
  showOnly("match");
  match.terminal = new Terminal($("match"), market);
  match.rival = rival;
  $("rival-name").textContent = `${rival.name} (bot)`;
  Sound.play("choose");
  matchMusic();
  $("bot-score").hidden = match.free;
  $("leave").textContent = match.free ? "Exit" : "Leave";
  $("chart-badge").textContent = match.free ? "No timer" : high ? `Practice, ${money(stake * 2)} pot` : "Practice";
  $("quantity").value = clampQuantity(Layout.data.quantity);
  updatePosition();
  updateScores();
  match.timer = setInterval(step, TICK_MS);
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

function step() {
  // Browsers slow down background tabs, so catch up using the real clock.
  const { market, bot, terminal } = match;
  let due = Math.floor((Date.now() - match.started) / TICK_MS);
  if (match.free && due - match.played > 1500) {
    // A free chart left in the background just carries on from where it was.
    match.started += (due - match.played) * TICK_MS;
    due = match.played;
  }
  due = Math.min(match.totalTicks, due);
  const count = due - match.played;
  while (match.played < due) {
    terminal.tick(market.tick());
    if (!match.free) bot.think(market);
    match.played++;
  }
  if (count) terminal.indicators.tick(count > 1);
  updateScores();
  if (match.played >= match.totalTicks) endMatch();
}

function updateScores() {
  const { market, me, bot } = match;
  for (const [id, trader] of [["my-pnl", me], ["their-pnl", bot]]) {
    const total = Math.round(trader.total(market.price));
    $(id).textContent = money(total, true);
    $(id).className = `number ${total > 0 ? "gain" : total < 0 ? "loss" : ""}`;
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
  updatePosition();
  updateScores();
}

function updatePosition() {
  const { position } = match.me;
  const size = Math.abs(position);
  match.terminal.view.showPosition(match.me);
  $("position").textContent = position
    ? `${position > 0 ? "Long" : "Short"} ${size} contract${size > 1 ? "s" : ""}${size === MAX_POSITION ? " (the most allowed)" : ""}`
    : "No open trade";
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
});

// ---------- Ending ----------

function cleanUp() {
  clearInterval(match.timer);
  Sound.stopMusic(1);
  match.terminal.destroy();
  match = null;
}

function endMatch(left = false) {
  const { me, bot, market, stake, high } = match;
  const mine = Math.round(me.total(market.price));
  const theirs = Math.round(bot.total(market.price));
  const result = left || mine < theirs ? "Lost" : mine > theirs ? "Won" : "Tied";
  const payout = { Won: stake * 2, Tied: stake, Lost: 0 }[result];
  if (payout) Wallet.change(payout);
  const foe = match.rival.name;
  const before = Wallet.read().stats.rating;
  Wallet.record({ result, rival: foe, stake, mine, theirs, change: payout - stake });
  const { rating, streak } = Wallet.read().stats;
  cleanUp();
  Sound.play({ Won: "win", Lost: "lose", Tied: "choose" }[result]);

  $("result-title").textContent = { Won: "You won", Lost: "You lost", Tied: "It's a tie" }[result];
  $("result-text").textContent = left ? `You left early, so your ${money(stake)} stake goes to ${foe}.`
    : `You finished at ${money(mine, true)} and ${foe} at ${money(theirs, true)}. ` +
    { Won: `You take the ${money(stake * 2)} pot.`, Lost: `Your ${money(stake)} stake goes to ${foe}.`,
      Tied: `Your ${money(stake)} stake is returned.` }[result];
  const moved = rating - before;
  $("result-record").textContent = `Rating ${rating} (${moved > 0 ? "+" : ""}${moved}).${streak > 1 ? ` That's ${streak} wins in a row.` : ""}`;
  meetRival();
  $("again").dataset.room = high ? "high-stakes" : "";
  showOnly("result");
  $("result-title").focus();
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
$("again").addEventListener("click", () => {
  // Back to the room you came from.
  history.replaceState(null, "", $("again").dataset.room ? "#high-stakes" : location.pathname);
  showRoom();
});

window.addEventListener("beforeunload", (event) => {
  if (match && !match.free) event.preventDefault(); // "Leave site?" while a stake is in play
});
