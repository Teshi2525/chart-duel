// The Wallet page: the big pig, adding demo credits, and recent matches.
const pig = new Piggy(document.getElementById("piggy"));

document.getElementById("pour").addEventListener("click", (event) => {
  const amount = Number(event.target.dataset.amount);
  if (!amount) return;
  Sound.wake();
  const before = Wallet.read().balance;
  const now = Wallet.change(amount);
  pig.pour(now, 3 + Math.round(amount / 60));
  document.getElementById("pour-message").textContent = now === before
    ? `Your piggy bank is full. It holds up to ${money(Wallet.MOST)}.` : `Added ${money(now - before)} in demo credits.`;
});

function showHistory() {
  const { history } = Wallet.read();
  document.getElementById("no-history").hidden = history.length > 0;
  document.getElementById("history-box").hidden = history.length === 0;
  document.getElementById("history").replaceChildren(...history.map((m) => {
    const row = document.createElement("tr");
    for (const text of [m.result, m.rival ? `${m.rival} (bot)` : "Practice bot", money(m.stake), money(m.mine, true), money(m.theirs, true), money(m.change, true)]) {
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
