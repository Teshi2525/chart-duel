// The Wallet page: demo balance and recent matches.
function render() {
  const { balance, history } = Wallet.read();
  document.getElementById("balance").textContent = money(balance);
  document.getElementById("no-history").hidden = history.length > 0;
  document.getElementById("history-box").hidden = history.length === 0;
  document.getElementById("history").replaceChildren(...history.map((m) => {
    const row = document.createElement("tr");
    for (const text of [m.result, money(m.stake), money(m.mine, true), money(m.theirs, true), money(m.change, true)]) {
      row.insertCell().textContent = text;
    }
    return row;
  }));
}

document.getElementById("reset").addEventListener("click", () => {
  Wallet.reset();
  render();
});
render();
