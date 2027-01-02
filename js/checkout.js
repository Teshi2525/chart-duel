// The private checkout: adding, taking out and using TEST money, and the owner's
// books. The server (server/cash.js) decides everything, and no payment company is
// connected. Keep the word "test" on every button that seems to move money, and
// never ask for an address, a card or a key here.
const Checkout = {
  box: document.getElementById("checkout"),
  data: null, // what the server last said
  books: null, // the same for the owner's part
  pick: { fee: 20, size: 2, market: "nas" },
  COINS: { BTC: "Bitcoin", SOL: "Solana", ETH: "Ethereum", USDC: "USDC" },
  KINDS: { deposit: "Test money added", withdraw: "Taken out", returned: "Withdrawal refused, returned", fee: "Evaluation fee", reward: "Reward", refund: "Fee returned" },

  async open() {
    if (!Online.on) { this.say("This section needs our server, which isn't switched on for this copy of the site."); return; }
    if (!Online.account) { this.say("Log in first. This section is private.", el("a", { class: "button red", href: "play.html" }, "Log in")); return; }
    try {
      await this.load();
      this.show();
    } catch (error) { this.say(error.message, el("button", { type: "button", class: "button", onclick: () => this.open() }, "Try again")); }
  },
  async load() {
    this.take(await Online.ask("cash"));
    this.books = this.data.owner ? await Online.ask("cash/books") : null;
  },
  take(data) {
    this.data = { open: this.data?.open ?? [], ...data };
    const { mode, inside, agreed = false, balance = 0 } = data;
    Online.take({ cash: { mode, inside, agreed, balance } });
  },
  say(text, ...more) { this.box.replaceChildren(el("p", { role: "status" }, text), ...more); },
  show() {
    const { mode, inside, agreed } = this.data;
    if (mode === "off") { this.say("This section is switched off."); return; }
    this.box.replaceChildren(...(!inside ? [this.locked()] : !agreed ? [this.rules()] : this.page()));
  },

  // A form that sends itself, and shows what went wrong under its button.
  form(title, fields, button, send, kind = "red") {
    const news = el("p", { class: "error", role: "alert" }), go = el("button", { class: `button ${kind}` }, button);
    return el("form", { class: "panel checkout-form", onsubmit: async (event) => {
      event.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      news.textContent = "";
      try { await send(new FormData(event.target)); } catch (error) { news.textContent = error.message; }
      go.disabled = false;
    } }, el("h2", {}, title), ...fields, go, news);
  },
  // Sends one thing and shows the page again. done is read out afterwards.
  async send(path, body, done) {
    this.take(await Online.ask(`cash/${path}`, body));
    try { await this.load(); } catch { /* it still worked, so show what we have */ }
    this.show();
    this.news(done);
  },
  news(text = "") { const line = document.getElementById("checkout-news"); if (line) line.textContent = text; },
  button(text, path, body, done, kind = "secondary") {
    return el("button", { type: "button", class: `button ${kind}`, onclick: async (event) => {
      event.target.disabled = true;
      try { await this.send(path, body, done); } catch (error) { event.target.disabled = false; this.news(error.message); }
    } }, text);
  },
  amount: (least) => el("label", {}, "Amount in dollars", el("input", { type: "number", name: "amount", min: least, step: "0.01", required: true, inputMode: "decimal", autocomplete: "off" })),
  coins(name) {
    return el("fieldset", {}, el("legend", {}, "Coin"), el("div", { class: "choices" }, ...this.data.coins.map((coin, i) =>
      el("label", { title: this.COINS[coin] ?? coin }, el("input", { type: "radio", name, value: coin, defaultChecked: !i }), coin))));
  },

  // ---------- Getting in ----------

  locked() {
    return this.form("This section is private", [
      el("p", {}, "It's for the people testing it. Enter the code you were given."),
      el("label", {}, "Code", el("input", { type: "password", name: "code", required: true, autocomplete: "off" })),
    ], "Open", (form) => this.send("unlock", { code: form.get("code") }));
  },
  rules() {
    const tick = (name, text) => el("label", { class: "tick" }, el("input", { type: "checkbox", name, required: true }), el("span", {}, text));
    return this.form("Read this once", [
      el("ul", {},
        el("li", {}, "All the money here is pretend. It can't be bought, sent, withdrawn or swapped for anything."),
        el("li", {}, "It's kept apart from your demo credits, and only used in evaluations with other people who are testing this."),
        el("li", {}, "The rules for passing, the fees and the rewards are the same as in the rest of the site. We pay the rewards from a fund of our own, never from anyone's fee. Most people don't pass, and the fee isn't returned if you don't."),
        el("li", {}, "This only tests whether a checkout works. Real money would need its own terms, which you'd be asked to accept first.")),
      tick("adult", "I'm 18 or older"), tick("rules", "I understand that this is test money"),
    ], "Go on", (form) => this.send("agree", { adult: form.has("adult"), rules: form.has("rules") }));
  },

  // ---------- The checkout ----------

  page() {
    const { balance, held, owner, least, left, log } = this.data;
    const news = el("p", { id: "checkout-news", class: "message", role: "status" });
    return [
      el("dl", { class: "test-balance" }, ...[["Test balance", balance], ["In evaluations", held]].map(([name, amount]) => el("div", {}, el("dt", {}, name), el("dd", {}, money(amount))))),
      news,
      ...this.waiting(),
      el("div", { class: "checkout-pair" },
        this.form("Add test money", [this.amount(least), this.coins("coin"), el("p", { class: "muted" }, left >= least ? `You can add ${money(left)} more today.` : "You've reached today's limit.")], "Start a test payment",
          (form) => this.send("deposit", { amount: Number(form.get("amount")), coin: form.get("coin") }, "Test payment started. It's waiting above.")),
        this.form("Take out test money", [this.amount(least), this.coins("coin"), el("label", {}, "Your DualTrading password", el("input", { type: "password", name: "password", required: true, autocomplete: "current-password" }))], "Ask for a test withdrawal",
          (form) => this.send("withdraw", { amount: Number(form.get("amount")), coin: form.get("coin"), password: form.get("password") }, "The owner will handle it. Nothing real is sent."), "")),
      this.moonpay(least, left),
      this.evaluations(),
      el("section", {}, el("h2", {}, "What has moved"), this.table(["Amount", "What", "When"], log.map((m) => [money(m.amount, true), this.KINDS[m.kind] ?? m.kind, this.when(m.made)]), "Nothing yet.")),
      ...(owner && this.books ? [this.owner()] : []),
    ];
  },
  when: (time) => new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
  table(heads, rows, none) {
    if (!rows.length) return el("p", { class: "muted" }, none);
    return el("div", { class: "table-scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", {}, h)))),
      el("tbody", {}, ...rows.map((row) => el("tr", {}, ...row.map((cell) => el("td", {}, cell)))))));
  },
  // Payments that haven't finished.
  waiting() {
    return this.data.payments.map(({ id, way, amount, coin }) => el("div", { class: "panel checkout-wait" },
      el("p", {}, el("strong", {}, way === "in" ? `Test payment of ${money(amount)} in ${coin}` : `Test withdrawal of ${money(amount)} in ${coin}`),
        way === "in" ? " A payment company's page would open here. Press the button to stand in for paying." : " Waiting for the owner."),
      way === "in" ? el("div", { class: "button-row" }, this.button("Pretend it was paid", "pretend", { id }, `${money(amount)} in test money added.`, ""), this.button("Cancel", "cancel", { id }, "Test payment cancelled.")) : null));
  },

  // ---------- A rehearsal of MoonPay ----------

  // What the server did with each pretend message, in words.
  HEARD: {
    added: ({ amount }) => `The message was genuine, so ${money(amount)} in test money was added. That's what's left after MoonPay's 2% fee.`,
    repeat: () => "The same message came again, and was ignored. Nothing was added twice.",
    refused: () => "The message wasn't signed by MoonPay, so it was refused. Nothing was added.",
    small: () => "Too little was sent for MoonPay to pass on. Nothing is added until the rest arrives.",
    review: () => "MoonPay is holding this deposit while they check it. Nothing is added.",
  },
  moonpay(least, left) {
    const ways = { arrives: "It arrives", twice: "MoonPay tells us twice", fake: "Someone fakes the message", small: "Too little is sent", review: "MoonPay holds it for checks" };
    return this.form("Rehearse a MoonPay deposit", [
      el("p", {}, "MoonPay isn't connected. This plays out the messages it would send our server, so you can see what the server does with each one."),
      this.amount(least), this.coins("coin"),
      el("fieldset", {}, el("legend", {}, "What happens"), el("div", { class: "choices" }, ...Object.entries(ways).map(([id, text], i) => el("label", {}, el("input", { type: "radio", name: "happens", value: id, defaultChecked: !i }), text)))),
      el("p", { class: "muted" }, left >= least ? `You can add ${money(left)} more today.` : "You've reached today's limit."),
    ], "Run the test deposit", async (form) => {
      const { heard, ...data } = await Online.ask("cash/rehearse", { amount: Number(form.get("amount")), coin: form.get("coin"), happens: form.get("happens") });
      this.take(data);
      try { await this.load(); } catch { /* it still worked, so show what we have */ }
      this.show();
      this.news(heard.map((h) => this.HEARD[h.did]?.(h) ?? "Nothing was added.").join(" "));
      document.getElementById("checkout-news")?.scrollIntoView({ block: "center" });
    });
  },

  // ---------- Evaluations with test money ----------

  evaluations() {
    const { pick, data } = this, fees = FEES.filter((fee) => fee <= data.mostFee);
    const choose = (name, title, values, label) => el("fieldset", {}, el("legend", {}, title), el("div", { class: "choices" }, ...values.map((value) =>
      el("label", {}, el("input", { type: "radio", name, value: String(value), defaultChecked: value === pick[name], onchange: () => { pick[name] = value; brief(); } }), label(value)))));
    const words = el("p", {}), go = el("button", { type: "button", class: "button red big", onclick: () => this.find(pick) });
    const brief = () => {
      const { fee, size, market } = pick, { seconds, weekend } = timingFor(fee, Date.now()), t = evaluationFor(fee, size, { market, weekend });
      words.textContent = `A simulated ${money(t.account)} account for ${seconds / 60} minutes. To pass: make ${money(t.target)}, never be down more than ${money(t.loss)}, place at least ${t.trades} trades, and finish ahead of anyone else who did all of that. If you pass, ${money(t.reward)} in test money goes to your test balance.`;
      go.disabled = data.balance < fee;
      go.textContent = go.disabled ? "Add test money first" : `Find ${size > 2 ? "traders" : "a trader"}, ${money(fee)} test fee`;
    };
    const section = el("section", { class: "panel checkout-form" }, el("h2", {}, "Use it in an evaluation"),
      ...data.open.map((seat) => el("div", { class: "checkout-seat" },
        el("p", {}, `${seat.waiting} ${seat.waiting === 1 ? "person is" : "people are"} waiting for a ${money(seat.fee)} evaluation on ${MARKETS[seat.market].label}${seat.size > 2 ? ` with ${seat.size} traders` : ""}.`),
        el("button", { type: "button", class: "button", disabled: data.balance < seat.fee, onclick: () => this.find(seat) }, `Join, ${money(seat.fee)} test fee`))),
      choose("fee", "Fee", fees, (v) => money(v)), choose("size", "Traders", GROUPS, (n) => (n === 2 ? "1 on 1" : `${n} traders`)), choose("market", "Market", Object.keys(MARKETS), (id) => MARKETS[id].label), words, go);
    brief();
    return section;
  },
  // The Trade page does the rest (see Remote.home). This is how it's told, and not
  // by the address, so that a link can't spend anything.
  find({ fee, size, market }) {
    try { sessionStorage.setItem("dualtrading-test", JSON.stringify({ fee, size, market })); } catch { this.news("Your browser is blocking storage, so this can't start."); return; }
    location.href = "play.html";
  },

  // ---------- For the owner ----------

  fill() {
    return el("form", { class: "checkout-fill", onsubmit: async (event) => {
      event.preventDefault();
      const go = event.target.querySelector("button"), amount = Number(new FormData(event.target).get("amount"));
      go.disabled = true;
      try { this.books = await Online.ask("cash/fill", { amount }); this.show(); this.news(`${money(amount)} in test money is in the reward fund.`); } catch (error) { go.disabled = false; this.news(error.message); }
      document.getElementById("checkout-news")?.scrollIntoView({ block: "center" });
    } }, this.amount(this.data.least), el("button", { class: "button" }, "Put test money in the fund"));
  },
  owner() {
    const { books: b } = this;
    const decide = (id, sent, done) => this.button(sent ? "Mark as sent" : "Refuse", "decide", { id, sent }, done, sent ? "" : "secondary");
    return el("section", { class: "panel checkout-form checkout-owner" }, el("h2", {}, "For the owner"), el("p", { class: "muted" }, "Only you see this part."),
      el("h3", {}, "Withdrawals to handle"),
      ...(b.requests.length ? b.requests.map((q) => el("div", { class: "checkout-seat" }, el("p", {}, `${q.name} asked for ${money(q.amount)} in ${q.coin}, ${this.when(q.made)}.`),
        el("div", { class: "button-row" }, decide(q.id, true, "Marked as sent."), decide(q.id, false, "Refused. The test money went back.")))) : [el("p", { class: "muted" }, "None.")]),
      el("h3", {}, "The reward fund"),
      el("p", {}, `${money(b.fund)} is free. Another ${money(b.aside)} is set aside for evaluations being traded now.`),
      el("p", { class: "muted" }, `The firm pays rewards from this. Fees never go into it. Each evaluation sets aside its reward before it starts, and can't start without it. The biggest, ${money(this.data.mostFee)} with ${Math.max(...GROUPS)} traders, needs ${money(evaluationFor(this.data.mostFee, Math.max(...GROUPS)).shared)}.`),
      this.fill(),
      el("h3", {}, "The books"),
      this.table(["Reward fund", "Amount"], [["Put in by you", b.filled], ["Paid in rewards", b.rewards], ["Set aside now", b.aside], ["Free", b.fund]].map(([name, n]) => [name, money(n)])),
      this.table(["Everything else", "Amount"], [["Added by people", b.added], ["In people's balances", b.balances], ["Fees for evaluations being traded", b.held], [`Fees the firm has earned, from ${b.evaluations} ${b.evaluations === 1 ? "evaluation" : "evaluations"}`, b.fees], ["Waiting to be sent", b.leaving], ["Sent out", b.out]].map(([name, n]) => [name, money(n)])),
      el("p", { class: b.off || b.wrong ? "error" : "message" }, b.off || b.wrong ? `The books are off by ${money(b.off)}. Stop and find out why.` : "Everything adds up."),
      el("h3", {}, "People in this section"), this.table(["Name", "Test balance"], b.people.map((p) => [p.name, money(p.balance)]), "Nobody yet."));
  },
};
// Logging in or out in another tab.
addEventListener("account", () => { if (Online.on && !Online.account) Checkout.open(); });
document.addEventListener("DOMContentLoaded", () => Checkout.open());
