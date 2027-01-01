// The Wallet page: the big pig, ways to add credits, and recent matches.
const pig = new Piggy(document.getElementById("piggy"));

// Only demo credits work. The other ways to pay have no fields and no address to
// send to, and choosing one saves nothing.
const methods = document.getElementById("methods");
function showMethod() {
  const { value } = methods.elements.method, coin = methods.elements.coin.value;
  document.getElementById("coins").hidden = value !== "crypto";
  document.getElementById("add-demo").hidden = value !== "demo";
  document.getElementById("method-message").textContent = {
    demo: "",
    card: "Card payments aren't connected yet, so nothing can be added this way. We'll never ask for your card details here.",
    bank: "Bank transfers aren't connected yet, so nothing can be added this way. We'll never ask for your bank details here.",
    crypto: `${coin} isn't connected yet, so nothing can be added this way. We don't have an address for ${coin}. If someone sends you one and says it's ours, don't pay it.`,
  }[value];
}
methods.addEventListener("change", showMethod);
showMethod(); // the browser may bring back an earlier choice

let pouring = false;
document.getElementById("pour").addEventListener("click", async (event) => {
  const amount = Number(event.target.dataset.amount), message = document.getElementById("pour-message");
  if (!amount || pouring) return;
  Sound.wake();
  const before = Wallet.read().balance;
  pouring = true;
  try {
    const earned = await Wallet.deposit(amount), now = Wallet.read().balance;
    pig.pour(now, 3 + Math.round(amount / 60));
    message.textContent = now === before
      ? `Your piggy bank is full. It holds up to ${money(Wallet.MOST)}.` : `Added ${money(now - before)} in demo credits.`;
    if (now > before) showPoints(earned);
  } catch (error) { message.textContent = error.message; }
  pouring = false;
});

// The first deposit each day earns DualPoints.
function showPoints(earned) {
  const line = document.getElementById("pour-points");
  if (!earned) { line.textContent = "You've had today's DualPoints for adding credits. They come back tomorrow."; return; }
  const names = earned.unlocked.map((tier) => (tier.theme ? `the ${Look.THEMES[tier.theme].label} theme` : `the ${BADGES[tier.badge].name} badge`));
  line.innerHTML = `+${earned.gained} DualPoints.${names.length ? ` You unlocked ${names.join(" and ")}.` : ""} <a href="duelpass.html">See your DuelPass</a>`;
}

async function showHistory() {
  let { history } = Wallet.read();
  if (Online.on && Online.account) {
    try { history = (await Online.ask("history")).map((m) => ({ ...m, friend: !m.bot })); } catch { return; }
  }
  document.getElementById("no-history").hidden = history.length > 0;
  document.getElementById("history-box").hidden = history.length === 0;
  document.getElementById("history").replaceChildren(...history.map((m) => {
    const row = document.createElement("tr");
    for (const text of [{ Won: "Passed", Lost: "Not passed", Tied: "Tie" }[m.result] ?? "", m.size > 2 ? `Group of ${m.size}` : !m.rival ? "Practice bot" : m.friend ? m.rival : `${m.rival} (bot)`, money(m.fee ?? m.stake ?? 0), money(m.mine, true), money(m.theirs, true), `${money(m.change, true)}${m.money === "cash" ? " test money" : ""}`]) {
      row.insertCell().textContent = text;
    }
    return row;
  }));
}

// Starting over can't be undone, so ask for a second click.
const reset = document.getElementById("reset");
const resetText = reset.textContent;
reset.addEventListener("click", () => {
  if (!reset.dataset.sure) {
    reset.dataset.sure = "yes";
    reset.textContent = "Clear everything?";
    setTimeout(() => { delete reset.dataset.sure; reset.textContent = resetText; }, 3500);
    return;
  }
  Wallet.reset();
  pig.set(Wallet.read().balance);
  showHistory();
});
showHistory();

// With a server the wallet belongs to an account, so it needs you to log in.
function showWho() {
  const out = Online.on && !Online.account;
  document.getElementById("log-in-first").hidden = !out;
  document.getElementById("test-checkout").hidden = out || Online.account?.cash?.mode !== "test"; // only where the owner has switched it on
  methods.hidden = out;
  document.getElementById("add-demo").hidden = out || methods.elements.method.value !== "demo";
}
addEventListener("account", () => {
  if (!pouring) pig.set(Wallet.read().balance);
  showWho();
});
showWho();
