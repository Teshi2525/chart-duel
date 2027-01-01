// The Play page: lobby, match clock, orders and result.
const STAKES = [5, 10, 25, 50, 100];
const LENGTHS = [1, 3, 5]; // minutes

const $ = (id) => document.getElementById(id);
let match = null;

function addChoices(boxId, name, values, chosen, label) {
  $(boxId).innerHTML = values.map((value) =>
    `<label><input type="radio" name="${name}" value="${value}"${value === chosen ? " checked" : ""}>${label(value)}</label>`).join("");
}
addChoices("stakes", "stake", STAKES, 10, (v) => `$${v}`);
addChoices("lengths", "length", LENGTHS, 3, (v) => `${v} min`);

function showOnly(id) {
  for (const section of ["lobby", "match", "result"]) $(section).hidden = section !== id;
  document.body.classList.toggle("trading", id === "match");
  scrollTo(0, 0);
}

function chartReady() {
  const ready = !!window.LightweightCharts;
  $("lobby-error").textContent = ready ? "" : "The chart didn't load. Check your internet connection and refresh the page.";
  return ready;
}

$("lobby-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (!chartReady()) return;
  const form = new FormData(event.target);
  const stake = Number(form.get("stake"));
  if (Wallet.read().balance < stake) {
    $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller stake, or reset your wallet on the Wallet page.";
    return;
  }
  Wallet.change(-stake);
  start(stake, Number(form.get("length")));
});
$("free-chart").addEventListener("click", () => { if (chartReady()) start(0, 0); });

// A length of 0 means a free chart: no timer, no bot and nothing at stake.
function start(stake, minutes) {
  showOnly("match");
  const now = Date.now();
  const market = new Market(crypto.getRandomValues(new Uint32Array(1))[0]);
  match = {
    market, stake, free: !minutes, me: new Trader(), bot: new Bot(),
    started: now, ends: now + minutes * 60000, played: 0,
    totalTicks: minutes ? (minutes * 60000) / TICK_MS : Infinity,
  };
  match.terminal = new Terminal($("match"), market);
  $("bot-score").hidden = match.free;
  $("leave").textContent = match.free ? "Exit" : "Leave";
  $("chart-badge").textContent = match.free ? "No timer" : "Practice";
  $("quantity").value = clampQuantity(Layout.data.quantity);
  updatePosition();
  updateScores();
  match.timer = setInterval(step, TICK_MS);
}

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
  if (side) me.trade(side * clampQuantity($("quantity").value), market.price);
  else me.flatten(market.price);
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
  match.terminal.destroy();
  match = null;
}

function endMatch(left = false) {
  const { me, bot, market, stake } = match;
  const mine = Math.round(me.total(market.price));
  const theirs = Math.round(bot.total(market.price));
  const result = left || mine < theirs ? "Lost" : mine > theirs ? "Won" : "Tied";
  const payout = { Won: stake * 2, Tied: stake, Lost: 0 }[result];
  if (payout) Wallet.change(payout);
  Wallet.record({ result, stake, mine, theirs, change: payout - stake });
  cleanUp();

  $("result-title").textContent = { Won: "You won", Lost: "You lost", Tied: "It's a tie" }[result];
  $("result-text").textContent = left ? `You left early, so your ${money(stake)} stake goes to the bot.`
    : `You finished at ${money(mine, true)} and the bot at ${money(theirs, true)}. ` +
    { Won: `You take the ${money(stake * 2)} pot.`, Lost: `Your ${money(stake)} stake goes to the bot.`,
      Tied: `Your ${money(stake)} stake is returned.` }[result];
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
$("again").addEventListener("click", () => showOnly("lobby"));

window.addEventListener("beforeunload", (event) => {
  if (match && !match.free) event.preventDefault(); // "Leave site?" while a stake is in play
});
