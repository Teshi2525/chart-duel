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

document.getElementById("pour").addEventListener("click", (event) => {
  const amount = Number(event.target.dataset.amount);
  if (!amount) return;
  Sound.wake();
  const before = Wallet.read().balance;
  const now = Wallet.change(amount);
  pig.pour(now, 3 + Math.round(amount / 60));
  document.getElementById("pour-message").textContent = now === before
    ? `Your piggy bank is full. It holds up to ${money(Wallet.MOST)}.` : `Added ${money(now - before)} in demo credits.`;
  if (now > before) showPoints(Pass.deposited());
});

// The first deposit each day earns DualPoints.
function showPoints(earned) {
  const line = document.getElementById("pour-points");
  if (!earned) { line.textContent = "You've had today's DualPoints for adding credits. They come back tomorrow."; return; }
  const names = earned.unlocked.map((tier) => (tier.theme ? `the ${Look.THEMES[tier.theme].label} theme` : `the ${BADGES[tier.badge].name} badge`));
  line.innerHTML = `+${earned.gained} DualPoints.${names.length ? ` You unlocked ${names.join(" and ")}.` : ""} <a href="duelpass.html">See your DuelPass</a>`;
}

function showHistory() {
  const { history } = Wallet.read();
  document.getElementById("no-history").hidden = history.length > 0;
  document.getElementById("history-box").hidden = history.length === 0;
  document.getElementById("history").replaceChildren(...history.map((m) => {
    const row = document.createElement("tr");
    for (const text of [{ Won: "Passed", Lost: "Not passed", Tied: "Tie" }[m.result] ?? "", m.size > 2 ? `Group of ${m.size}` : !m.rival ? "Practice bot" : m.friend ? m.rival : `${m.rival} (bot)`, money(m.fee ?? m.stake ?? 0), money(m.mine, true), money(m.theirs, true), money(m.change, true)]) {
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
