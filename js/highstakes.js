// The high stakes room: any whole amount over $100, agreed between two traders.
// Each trader gives the most they'd play for and the least they'd accept.
// Runs after play.js and uses its start(), showOnly() and $().
const HIGH_FROM = 101;

// The stake two offers settle on: the most that both accept, or null if they don't meet.
function agreedStake(a, b) {
  const stake = Math.min(a.most, b.most);
  return stake >= Math.max(a.least, b.least) ? stake : null;
}
const offerText = ({ least, most }) => (least === most ? `${money(most)} only` : `${money(least)} to ${money(most)}`);

const HighStakes = {
  waiting: {}, // pace and match length -> the bots waiting there
  pace: Layout.data.pace,
  length: usualLength(Layout.data.pace),
  deal: null, // what the confirm window is asking about
  timer: 0, // set while your own offer is up

  get room() { return lengthText(this.pace, this.length); },

  // ---------- Your offer ----------

  // Reads the form. Returns { most, least } or { error }.
  offer() {
    const { balance } = Wallet.read();
    const most = $("high-most").valueAsNumber;
    const flexible = $("high-form").elements.flexible.value === "yes";
    const least = flexible ? $("high-least").valueAsNumber : most;
    if (balance < HIGH_FROM) return { error: `You need more than $100 in demo credits to play here. You have ${money(balance)}.`, poor: true };
    if (!Number.isInteger(most) || !Number.isInteger(least)) return { error: "Enter whole dollar amounts." };
    if (most < HIGH_FROM || least < HIGH_FROM) return { error: "High stakes starts above $100." };
    if (most > balance) return { error: `You have ${money(balance)} in demo credits, so you can't offer ${money(most)}.`, poor: true };
    if (least > most) return { error: "The least you'd accept can't be more than the most you'd play for." };
    return { most, least };
  },

  // ---------- Who's waiting ----------

  // Bots with made-up offers. Some want one exact amount, others are flexible.
  fill() {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    for (const room of Object.keys(PACES).flatMap((pace) => lengthsFor(pace).map((length) => lengthText(pace, length)))) {
      const bots = [...RIVALS].sort(() => Math.random() - 0.5);
      this.waiting[room] = [[150, 180, 200], [230, 275, 320], [400, 500, 600], [750, 900, 1000], [1500, 2500, 5000]].map((amounts, i) => {
        const most = any(amounts);
        const least = Math.random() < 0.4 ? most : Math.max(HIGH_FROM, Math.round((most * any([0.4, 0.5, 0.7])) / 10) * 10);
        return { rival: bots[i], most, least };
      });
    }
  },

  // What you'd play this trader for, and whether it's inside your offer.
  terms(mine, theirs) {
    const stake = agreedStake(mine, theirs);
    if (stake) return { stake, meets: true, note: "" };
    const below = theirs.most < mine.least;
    return { stake: below ? theirs.most : theirs.least, meets: false, note: below ? "Lower than you wanted" : "Higher than you wanted" };
  },

  show() {
    const mine = this.offer();
    const { balance } = Wallet.read();
    $("high-error").textContent = mine.error ?? "";
    $("high-wallet").hidden = !mine.poor;
    $("high-post").disabled = !!mine.error;
    $("high-summary").textContent = mine.error ? "" : mine.least === mine.most
      ? `You'll only play for exactly ${money(mine.most)}.`
      : `You'll play for anything from ${money(mine.least)} to ${money(mine.most)}.`;
    $("high-least-row").hidden = $("high-form").elements.flexible.value !== "yes";

    const rows = this.waiting[this.room].map((theirs) => ({ theirs, ...(mine.error ? { stake: theirs.most, meets: false, note: "" } : this.terms(mine, theirs)) }));
    rows.sort((a, b) => b.meets - a.meets || (a.meets ? b.stake - a.stake : a.stake - b.stake));
    $("high-list").replaceChildren(...rows.map(({ theirs, stake, meets, note }) => {
      const row = document.createElement("li");
      const who = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = `${theirs.rival.name} (bot)`;
      const rating = document.createElement("small");
      rating.textContent = `Rating ${theirs.rival.rating}`;
      who.append(name, rating);
      const range = document.createElement("div");
      range.className = "range number";
      range.textContent = offerText(theirs);
      const why = document.createElement("small");
      const short = stake > balance;
      why.textContent = short ? "More than you have" : note;
      range.append(why);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `button ${meets ? "" : "secondary"}`;
      button.textContent = `Play for ${money(stake)}`;
      button.setAttribute("aria-label", `Play ${theirs.rival.name} for ${money(stake)}`);
      button.disabled = !!mine.error || short;
      button.addEventListener("click", () => this.ask(theirs, stake));
      row.append(who, range, button);
      return row;
    }));
  },

  // ---------- Putting your offer up ----------

  post() {
    const mine = this.offer();
    if (mine.error) return;
    $("high-form").hidden = true;
    $("high-posted").hidden = false;
    $("high-posted-text").textContent = `${offerText(mine)}, ${this.room}`;
    $("high-cancel").focus();
    // A bot whose own offer meets yours turns up after a few seconds.
    this.timer = setTimeout(() => {
      const taken = this.waiting[this.room].map((t) => t.rival);
      const free = RIVALS.filter((r) => !taken.includes(r));
      const stake = mine.least + Math.round(Math.random() * (mine.most - mine.least));
      const round = Math.round(stake / 10) * 10;
      const most = round >= mine.least && round <= mine.most ? round : stake;
      const theirs = { rival: free[Math.floor(Math.random() * free.length)], most, least: most };
      this.unpost();
      this.ask(theirs, agreedStake(mine, theirs));
    }, 2500 + Math.random() * 3500);
  },
  unpost() {
    clearTimeout(this.timer);
    this.timer = 0;
    $("high-form").hidden = false;
    $("high-posted").hidden = true;
  },

  // ---------- Agreeing ----------

  ask(theirs, stake) {
    if (this.timer) this.unpost();
    this.deal = { rival: theirs.rival, stake, pace: this.pace, length: this.length };
    $("deal-title").textContent = `${theirs.rival.name} (bot) will play for ${money(stake)}`;
    $("deal-length").textContent = this.room;
    $("deal-stake").textContent = money(stake);
    $("deal-pot").textContent = money(stake * 2);
    $("deal-left").textContent = money(Wallet.read().balance - stake);
    Sound.play("choose");
    $("deal").showModal();
  },
  accept() {
    const { deal } = this;
    $("deal").close();
    if (!deal || match || !chartReady("high-error")) return;
    // Credits may have been spent in another tab since the window opened.
    if (Wallet.read().balance < deal.stake) { this.show(); return; }
    rival = deal.rival;
    Wallet.change(-deal.stake);
    start({ ...deal, high: true });
  },

  open() {
    this.fill();
    this.show();
    showOnly("high-room");
  },
};

addChoices("high-paces", "high-pace", Object.keys(PACES), HighStakes.pace, (v) => PACES[v]);
const showHighLengths = () => addChoices("high-lengths", "high-length", lengthsFor(HighStakes.pace), HighStakes.length, (v) => lengthText(HighStakes.pace, v));
showHighLengths();
{
  // Start from an offer the wallet can cover.
  const { balance } = Wallet.read();
  const most = Math.max(HIGH_FROM, Math.min(500, balance));
  $("high-most").value = most;
  $("high-least").value = Math.max(HIGH_FROM, Math.min(200, most));
}

$("high-form").addEventListener("input", (event) => {
  if (event.target.name === "high-length") HighStakes.length = Number(event.target.value);
  if (event.target.name === "high-pace") {
    HighStakes.pace = event.target.value;
    HighStakes.length = usualLength(HighStakes.pace);
    showHighLengths();
  }
  HighStakes.show();
});
$("high-form").addEventListener("submit", (event) => { event.preventDefault(); HighStakes.post(); });
$("high-quick").addEventListener("click", (event) => {
  const amount = Number(event.target.dataset.amount);
  if (!amount) return;
  $("high-most").value = amount;
  if ($("high-least").valueAsNumber > amount) $("high-least").value = amount;
  HighStakes.show();
});
$("high-cancel").addEventListener("click", () => { HighStakes.unpost(); $("high-post").focus(); });
$("deal-yes").addEventListener("click", () => HighStakes.accept());
$("deal-no").addEventListener("click", () => $("deal").close());
$("deal").addEventListener("close", () => { HighStakes.deal = null; });

// play.html#high-stakes opens the room, and Back returns to the lobby.
function showRoom() {
  if (match) return;
  if (finish) closeFinish();
  if ($("deal").open) $("deal").close();
  if (HighStakes.timer) HighStakes.unpost();
  if (location.hash === "#high-stakes") HighStakes.open(); else showOnly("lobby");
}
addEventListener("hashchange", showRoom);
if (location.hash === "#high-stakes") showRoom();
