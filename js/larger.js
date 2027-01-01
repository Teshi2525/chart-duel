// Larger evaluations: any whole fee over $100. Each trader gives the size they
// want and the smallest they'd take, and both get the same evaluation.
// Runs after play.js and uses its start(), showOnly() and $().

const offerText = ({ least, most }) => (least === most ? `${money(most)} only` : `${money(least)} to ${money(most)}`);

const Larger = {
  waiting: [], // the bots looking for an evaluation
  deal: null, // what the confirm window is asking about
  timer: 0, // set while you are looking for a trader

  // ---------- The size you want ----------

  // Reads the form. Returns { most, least } or { error }.
  offer() {
    const { balance } = Wallet.read();
    const most = $("high-most").valueAsNumber;
    const flexible = $("high-form").elements.flexible.value === "yes";
    const least = flexible ? $("high-least").valueAsNumber : most;
    if (balance < HIGH_FROM) return { error: `You need more than $100 in demo credits for a larger evaluation. You have ${money(balance)}.`, poor: true };
    if (!Number.isInteger(most) || !Number.isInteger(least)) return { error: "Enter whole dollar amounts." };
    if (most < HIGH_FROM || least < HIGH_FROM) return { error: "Larger evaluations start above $100." };
    if (most > balance) return { error: `You have ${money(balance)} in demo credits, so you can't buy a ${money(most)} evaluation.`, poor: true };
    if (least > most) return { error: "The smallest size can't be more than the one you want." };
    return { most, least };
  },

  // ---------- Who's waiting ----------

  // Bots with made-up sizes. Some want one exact amount, others are flexible.
  fill() {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    const bots = [...RIVALS].sort(() => Math.random() - 0.5);
    this.waiting = [[150, 180, 200], [230, 275, 320], [400, 500, 600], [750, 900, 1000], [1500, 2500, 5000]].map((amounts, i) => {
      const most = any(amounts);
      const least = Math.random() < 0.4 ? most : Math.max(HIGH_FROM, Math.round((most * any([0.4, 0.5, 0.7])) / 10) * 10);
      return { rival: bots[i], most, least };
    });
  },

  // The evaluation you'd share with this trader, and whether it suits you.
  terms(mine, theirs) {
    const fee = agreedFee(mine, theirs);
    if (fee) return { fee, meets: true, note: "" };
    const below = theirs.most < mine.least;
    return { fee: below ? theirs.most : theirs.least, meets: false, note: below ? "Smaller than you wanted" : "Larger than you wanted" };
  },

  show() {
    const mine = this.offer();
    const { balance } = Wallet.read(), { open, opens, ends } = timingFor(HIGH_FROM, Live.now());
    $("high-hours").textContent = open ? `Today's session is open. Any evaluation you start now runs until ${clockTime(ends)} New York time.`
      : `These run from 9:30 AM to 3:50 PM on weekdays and to 4:00 PM on weekends, New York time. None start in the last hour. The next session opens ${newYork(opens).day === newYork(Live.now()).day ? "today" : "tomorrow"} at ${clockTime(opens)}.`;
    this.wasOpen = open;
    $("high-error").textContent = mine.error ?? "";
    $("high-wallet").hidden = !mine.poor;
    $("high-post").disabled = !!mine.error || !open;
    $("high-summary").textContent = mine.error ? "" : mine.least === mine.most
      ? `You'll only be matched on a ${money(mine.most)} evaluation.`
      : `You'll be matched on an evaluation from ${money(mine.least)} to ${money(mine.most)}.`;
    $("high-least-row").hidden = $("high-form").elements.flexible.value !== "yes";

    const rows = this.waiting.map((theirs) => ({ theirs, ...(mine.error ? { fee: theirs.most, meets: false, note: "" } : this.terms(mine, theirs)) }));
    rows.sort((a, b) => b.meets - a.meets || (a.meets ? b.fee - a.fee : a.fee - b.fee));
    $("high-list").replaceChildren(...rows.map(({ theirs, fee, meets, note }) => {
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
      const short = fee > balance;
      why.textContent = short ? "More than you have" : note;
      range.append(why);
      const button = document.createElement("button");
      button.type = "button";
      button.className = `button ${meets ? "" : "secondary"}`;
      button.textContent = `Buy for ${money(fee)}`;
      button.setAttribute("aria-label", `Buy the ${money(fee)} evaluation with ${theirs.rival.name}`);
      button.disabled = !!mine.error || short || !open;
      button.addEventListener("click", () => this.ask(theirs, fee));
      row.append(who, range, button);
      return row;
    }));
  },

  // ---------- Looking for a trader ----------

  post() {
    const mine = this.offer();
    if (mine.error) return;
    $("high-form").hidden = true;
    $("high-posted").hidden = false;
    $("high-posted-text").textContent = offerText(mine);
    $("high-cancel").focus();
    // A bot who wants a size that suits you turns up after a few seconds.
    this.timer = setTimeout(() => {
      const taken = this.waiting.map((t) => t.rival);
      const free = RIVALS.filter((r) => !taken.includes(r));
      const fee = mine.least + Math.round(Math.random() * (mine.most - mine.least));
      const round = Math.round(fee / 10) * 10;
      const most = round >= mine.least && round <= mine.most ? round : fee;
      const theirs = { rival: free[Math.floor(Math.random() * free.length)], most, least: most };
      this.unpost();
      this.ask(theirs, agreedFee(mine, theirs));
    }, 2500 + Math.random() * 3500);
  },
  unpost() {
    clearTimeout(this.timer);
    this.timer = 0;
    $("high-form").hidden = false;
    $("high-posted").hidden = true;
  },

  // ---------- Agreeing ----------

  ask(theirs, fee) {
    if (this.timer) this.unpost();
    if (!timingFor(fee, Live.now()).open) { this.show(); return; }
    this.deal = { rival: theirs.rival, fee };
    $("deal-title").textContent = `${money(fee)} evaluation with ${theirs.rival.name} (bot)`;
    $("deal-fee").textContent = money(fee);
    fillTerms($("deal"), fee);
    $("deal-left").textContent = money(Wallet.read().balance - fee);
    Sound.play("choose");
    $("deal").showModal();
  },
  async accept() {
    const { deal } = this, id = Layout.data.market;
    $("deal").close();
    if (!deal || match || !chartReady("high-error")) return;
    const ready = await Live.ready(id);
    if (match) return;
    this.show();
    if (!timingFor(deal.fee, Live.now()).open) return; // the session closed while the window was open
    if (!ready) { $("high-error").textContent = "Live prices aren't coming through. Check your internet connection and try again. You haven't been charged."; return; }
    if (!(await Running.claim())) { $("high-error").textContent = "You already have an evaluation open in another tab. Finish that one first."; return; }
    if (match) return;
    // Credits may have been spent in another tab since the window opened.
    if (Wallet.read().balance < deal.fee) { Running.release(); this.show(); return; }
    rival = deal.rival;
    Wallet.change(-deal.fee);
    start({ fee: deal.fee, high: true, marketId: id });
  },

  open() {
    this.fill();
    this.show();
    clearInterval(this.hours);
    this.hours = setInterval(() => { if (!match && !$("high-room").hidden && !this.timer && timingFor(HIGH_FROM, Live.now()).open !== this.wasOpen) this.show(); }, 5000);
    showOnly("high-room");
  },
  close() {
    if ($("deal").open) $("deal").close();
    if (this.timer) this.unpost();
  },
};

{
  // Start from a size the wallet can cover.
  const { balance } = Wallet.read();
  const most = Math.max(HIGH_FROM, Math.min(500, balance));
  $("high-most").value = most;
  $("high-least").value = Math.max(HIGH_FROM, Math.min(200, most));
}

$("high-form").addEventListener("input", () => Larger.show());
$("high-form").addEventListener("submit", (event) => { event.preventDefault(); Larger.post(); });
$("high-quick").addEventListener("click", (event) => {
  const amount = Number(event.target.dataset.amount);
  if (!amount) return;
  $("high-most").value = amount;
  if ($("high-least").valueAsNumber > amount) $("high-least").value = amount;
  Larger.show();
});
$("high-cancel").addEventListener("click", () => { Larger.unpost(); $("high-post").focus(); });
$("deal-yes").addEventListener("click", () => Larger.accept());
$("deal-no").addEventListener("click", () => $("deal").close());
$("deal").addEventListener("close", () => { Larger.deal = null; });
