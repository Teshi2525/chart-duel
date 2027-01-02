// Adding and taking out money, and the owner's books. Two pages use it: the
// customers' wallet.html, for real money once that's switched on, and the private
// checkout.html, for TEST money on a practice network where coins are free and worth
// nothing. The server (server/cash.js) decides everything, and says which it is.
// Payments open on Request Network's own page. With test money, keep the word "test"
// on every button that seems to move money. Never ask for an address, a card or a key
// here. Withdrawals go back to the wallet that paid.
const Checkout = {
  box: document.getElementById("checkout"),
  data: null, // what the server last said
  PAGES: "https://pay.request.network/",
  books: null, // the same for the owner's part
  pick: { fee: 20, size: 2, market: "nas" },
  customers: document.body.dataset.page === "wallet",
  get live() { return ["live", "review", "own"].includes(this.data?.mode); }, // review and own: the private copies, with practice coins and the owners' own money
  // "test " with test money, and nothing with real money.
  get test() { return this.live ? "" : "test "; },
  KINDS: { deposit: "Added", withdraw: "Taken out", returned: "Withdrawal refused, returned", fee: "Evaluation fee", reward: "Reward", refund: "Fee returned" },

  async open() {
    if (this.customers && !OPEN) return; // the page says that it isn't open yet
    this.box.hidden = false;
    document.getElementById("wallet-closed")?.remove();
    document.getElementById("wallet-title")?.removeAttribute("hidden");
    if (!Online.on) { this.say("This section needs our server, which isn't switched on for this copy of the site."); return; }
    if (!Online.account) { this.say(this.customers ? "Log in to see your wallet." : "Log in first. This section is private.", el("a", { class: "button red", href: "play.html" }, "Log in")); return; }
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
    this.data = { open: this.data?.open ?? [], serves: this.data?.serves ?? true, ...data };
    const { mode, inside, agreed = false, balance = 0 } = data;
    Online.take({ cash: { mode, inside, agreed, balance } });
  },
  say(text, ...more) { this.box.replaceChildren(el("p", { role: "status" }, text), ...more); },
  show() {
    const { mode, inside, agreed } = this.data;
    if (mode === "off" || this.customers !== this.live) { this.say(this.customers ? "The wallet isn't open yet. There's nothing to pay." : "This section is switched off."); return; }
    this.box.replaceChildren(...(!inside || (this.live && !this.data.owner && location.hash === "#owner") ? [this.locked()] : !agreed ? [this.rules()] : this.all()));
    this.watch();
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
  // pay: go straight on to the new payment page.
  async send(path, body, done, pay = false) {
    this.take(await Online.ask(`cash/${path}`, body));
    try { await this.load(); } catch { /* it still worked, so show what we have */ }
    this.show();
    this.news(done);
    const url = pay && this.data.payments.find((p) => p.way === "in")?.url;
    if (url && url.startsWith(this.PAGES)) location.href = url;
  },
  news(text = "") { const line = document.getElementById("checkout-news"); if (line) line.textContent = text; },
  button(text, path, body, done, kind = "secondary") {
    return el("button", { type: "button", class: `button ${kind}`, onclick: async (event) => {
      event.target.disabled = true;
      try { await this.send(path, body, done); } catch (error) { event.target.disabled = false; this.news(error.message); }
    } }, text);
  },
  amount: (least) => el("label", {}, "Amount in dollars", el("input", { type: "number", name: "amount", min: least, step: "0.01", required: true, inputMode: "decimal", autocomplete: "off" })),
  short: (wallet) => `${wallet.slice(0, 6)}...${wallet.slice(-4)}`,
  // Only ever Request Network's own page, in a tab of its own.
  page(url, text) {
    if (!url?.startsWith(this.PAGES)) return null;
    return el("a", { class: "button", href: url, target: "_blank", rel: "noopener noreferrer" }, text);
  },
  // For anyone who doesn't want to wait for the page to notice.
  paid() {
    return el("button", { type: "button", class: "button secondary", onclick: async (event) => {
      event.target.disabled = true;
      const before = this.state();
      try { await this.load(); } catch (error) { this.news(error.message); event.target.disabled = false; return; }
      if (this.state() === before) { event.target.disabled = false; this.news("It hasn't arrived yet. That can take a minute or two, and this page keeps checking."); } else { this.show(); this.news(`Your ${this.test}payment has arrived.`); }
    } }, "I've paid");
  },
  // While something is waiting, asks the server now and then whether it's been paid.
  watch() {
    clearTimeout(this.timer);
    if (!this.data?.payments?.length && !this.books?.requests.some((q) => q.url)) return;
    this.timer = setTimeout(async () => {
      const before = this.state();
      if (!document.hidden) try { await this.load(); } catch { /* tried again below */ }
      // Left alone if nothing changed, so a half-filled form isn't lost.
      if (this.state() !== before) { this.show(); this.news(`A ${this.test}payment has gone through.`); } else this.watch();
    }, 6000);
  },
  state() { return JSON.stringify([this.data?.balance, this.data?.payments?.map((p) => p.id), this.books?.requests.map((q) => q.id)]); },

  // ---------- Getting in ----------

  locked() {
    return this.form(this.live ? "For the owner" : "This section is private", [
      el("p", {}, this.live ? "Enter the owner's code to see the books and send withdrawals." : "It's for the people testing it. Enter the code you were given."),
      el("label", {}, "Code", el("input", { type: "password", name: "code", required: true, autocomplete: "off" })),
    ], "Open", async (form) => { await this.send("unlock", { code: form.get("code") }); if (this.live) { history.replaceState(null, "", location.pathname); this.show(); } });
  },
  rules() {
    const tick = (name, text) => el("label", { class: "tick" }, el("input", { type: "checkbox", name, required: true }), el("span", {}, text));
    if (this.live) {
      if (!this.data.serves) return el("section", { class: "panel checkout-form" }, el("h2", {}, "Not in your country yet"), el("p", {}, "Paid evaluations aren't available where you are. The practice chart is free everywhere the site is open."));
      return this.form("Before you add money", [
        ...this.warnings(),
        el("ul", {},
          this.data.mode === "review" ? el("li", {}, el("strong", {}, "This is the review copy, so the coins are practice ones, worth nothing. Customers would see the rest as it is.")) : null,
          el("li", {}, "This is real money. An evaluation costs its fee, and the fee isn't returned if you don't pass or if you leave early. Most people don't pass."),
          el("li", {}, "We pay rewards from a fund of our own, never from another trader's fee."),
          el("li", {}, `You pay in ${this.data.coin ? `${this.data.coin} on ${this.data.network}` : "a crypto coin"}, on Request Network's own page, from a crypto wallet that you control. Payments like these can't be reversed.`),
          el("li", {}, "Withdrawals go back to the wallet you last paid from. We send each one by hand, so it isn't instant."),
          el("li", {}, "Only add what you can afford to spend. ", el("a", { href: "rules.html" }, "Read how to pass"), " and ", el("a", { href: "terms.html" }, "the terms"), " first.")),
        tick("adult", "I'm 18 or older"), tick("rules", "I've read this, and I agree to the terms"),
      ], "Open my wallet", (form) => this.send("agree", { adult: form.has("adult"), rules: form.has("rules") }));
    }
    return this.form("Read this once", [
      el("ul", {},
        el("li", {}, "All the money here is test money. Its coins come free from a practice network called Sepolia, and are worth nothing."),
        el("li", {}, "Payments open on Request Network's own page, and need a crypto wallet such as MetaMask, switched to Sepolia. Never send real crypto."),
        el("li", {}, "It's only used in evaluations with other people who are testing this."),
        el("li", {}, "The rules for passing, the fees and the rewards are the same as in the rest of the site. We pay the rewards from a fund of our own, never from anyone's fee. Most people don't pass, and the fee isn't returned if you don't."),
        el("li", {}, "This only tests whether a checkout works. Real money would need its own terms, which you'd be asked to accept first.")),
      tick("adult", "I'm 18 or older"), tick("rules", "I understand that this is test money"),
    ], "Go on", (form) => this.send("agree", { adult: form.has("adult"), rules: form.has("rules") }));
  },

  // ---------- The checkout ----------

  all() {
    const { balance, held, owner, least, left, log, ready, coin, network, wallet, serves } = this.data, { test, live } = this;
    const news = el("p", { id: "checkout-news", class: "message", role: "status" });
    const panel = (title, text) => el("section", { class: "panel checkout-form" }, el("h2", {}, title), el("p", {}, text));
    return [
      el("dl", { class: "test-balance" }, ...[[live ? "Your balance" : "Test balance", balance], ["In evaluations", held]].map(([name, amount]) => el("div", {}, el("dt", {}, name), el("dd", {}, money(amount))))),
      news,
      ...(live ? this.warnings() : []),
      ...this.waiting(),
      el("div", { class: "checkout-pair" },
        !serves ? panel("Add money", "Adding money isn't available where you are. You can still take yours out.")
          : ready ? this.form(`Add ${test}money`, [this.amount(least), el("p", { class: "muted" }, `You pay in ${coin} on ${network}. ${left >= least ? `You can add ${money(left)} more today.` : "You've reached today's limit."}`)], `Make a ${test}payment page`,
            (form) => this.send("deposit", { amount: Number(form.get("amount")) }, `Your ${test}payment page is ready. Opening it now.`, true))
            : panel(`Add ${test}money`, "Request Network isn't set up yet, so nothing can be added."),
        wallet ? this.form(`Take out ${test}money`, [this.amount(least), el("p", { class: "muted" }, `It goes back to the wallet you last paid from, ${this.short(wallet)}.`), el("label", {}, "Your DualTrading password", el("input", { type: "password", name: "password", required: true, autocomplete: "current-password" }))], `Ask for a ${test}withdrawal`,
          (form) => this.send("withdraw", { amount: Number(form.get("amount")), password: form.get("password") }, live ? "We'll send it to your wallet, and check it by hand first." : "The owner will send it from their wallet."), "")
          : panel(`Take out ${test}money`, "Withdrawals go back to the wallet you paid from. Add some first.")),
      live ? el("p", { class: "button-row" }, el("a", { class: "button red big", href: "play.html" }, "Choose an evaluation"), el("a", { class: "button secondary", href: "rules.html" }, "How to pass")) : this.evaluations(),
      el("section", {}, el("h2", {}, "What has moved"), this.table(["Amount", "What", "When"], log.map((m) => [money(m.amount, true), this.KINDS[m.kind] ?? m.kind, this.when(m.made)]), "Nothing yet.")),
      ...(live ? [this.seller()] : []),
      ...(owner && this.books ? [this.owner()] : []),
    ];
  },
  // What someone should know before they pay, while it's true.
  warnings() {
    const { upTo, mostFee, seller } = this.data, list = [];
    if (!upTo) list.push("No evaluation can start right now, because our reward fund is empty. You can add money, but you couldn't use it yet.");
    else if (upTo < mostFee) list.push(`Right now our reward fund only covers one on one evaluations up to ${money(upTo)}. Larger ones can't start yet.`);
    if (!seller) list.push("We haven't published the seller's details yet, so you can't see who you're paying.");
    return list.map((text) => el("p", { class: "error" }, el("strong", {}, "Before you pay: "), text));
  },
  // Who customers are paying, and how to reach them.
  seller() {
    if (!this.data.seller) return el("section", {}, el("h2", {}, "Who you're paying"), el("p", {}, "We haven't published the seller's name, business address, email and phone number yet."));
    const { name, address, email, phone } = this.data.seller;
    return el("section", {}, el("h2", {}, "Who you're paying"), el("p", {}, `${name}, ${address}`), el("p", {}, el("a", { href: `mailto:${email}` }, email), `, ${phone}`));
  },
  when: (time) => new Date(time).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
  table(heads, rows, none) {
    if (!rows.length) return el("p", { class: "muted" }, none);
    return el("div", { class: "table-scroll" }, el("table", {}, el("thead", {}, el("tr", {}, ...heads.map((h) => el("th", {}, h)))),
      el("tbody", {}, ...rows.map((row) => el("tr", {}, ...row.map((cell) => el("td", {}, cell)))))));
  },
  // Payments that haven't finished.
  waiting() {
    return this.data.payments.map(({ id, way, amount, coin, url, wallet }) => el("div", { class: "panel checkout-wait" },
      el("p", {}, el("strong", {}, `${this.live ? "" : "Test "}${way === "in" ? "payment" : "withdrawal"} of ${money(amount)} in ${coin}`.replace(/^./, (c) => c.toUpperCase())),
        way === "in" ? " It's added here by itself once Request Network says it's paid. That can take a minute or two." : ` Waiting for ${this.live ? "us" : "the owner"} to send it${wallet ? ` to ${this.short(wallet)}` : ""}.`),
      way === "in" ? el("div", { class: "button-row" }, this.page(url, `Open the ${this.test}payment page`), this.paid(), this.button("Cancel", "cancel", { id }, "Payment cancelled. Don't pay its page now.")) : null));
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
      try { this.books = await Online.ask("cash/fill", { amount }); this.show(); this.news(`${money(amount)} ${this.live ? "" : "in test money "}is in the reward fund.`); } catch (error) { go.disabled = false; this.news(error.message); }
      document.getElementById("checkout-news")?.scrollIntoView({ block: "center" });
    } }, this.amount(this.data.least), el("button", { class: "button" }, this.live ? "Record money put in the fund" : "Put test money in the fund"));
  },
  owner() {
    const { books: b } = this;
    const pay = (q) => el("button", { type: "button", class: "button", onclick: async (event) => {
      event.target.disabled = true;
      try { this.books = await Online.ask("cash/pay", { id: q.id }); this.show(); this.news("The page to send it is ready. Open it below, and check the amount and the wallet before you sign."); } catch (error) { event.target.disabled = false; this.news(error.message); }
    } }, "Get ready to send");
    const refuse = (q) => el("button", { type: "button", class: "button secondary", onclick: async (event) => {
      const go = event.target;
      if (q.url && !go.dataset.sure) { go.dataset.sure = "yes"; go.textContent = "Refuse, and never sign its page"; return; }
      go.disabled = true;
      try { this.books = await Online.ask("cash/refuse", { id: q.id }); await this.load(); this.show(); this.news(`Refused. The ${this.test}money went back to their balance.`); } catch (error) { go.disabled = false; this.news(error.message); }
    } }, "Refuse");
    const { setUp } = b;
    return el("section", { class: "panel checkout-form checkout-owner" }, el("h2", {}, "For the owner"), el("p", { class: "muted" }, "Only you see this part."),
      el("h3", {}, "Request Network"),
      el("p", {}, setUp.ready ? `Ready. Customers pay ${setUp.coin} into your wallet, ${this.short(setUp.wallet)}, on ${this.data.network}.` : "Not set up yet. It needs RN_CLIENT_ID and RN_DESTINATION."),
      setUp.ready && !setUp.messages ? el("p", { class: "muted" }, "Its messages aren't set up (RN_WEBHOOK_SECRET). Payments still arrive, but can take a minute longer to show.") : null,
      el("h3", {}, "Withdrawals to handle"),
      ...(b.requests.length ? b.requests.map((q) => el("div", { class: "checkout-seat" }, el("p", {}, `${q.name} asked for ${money(q.amount)} in ${q.coin}, ${this.when(q.made)}.${q.wallet ? ` It goes to ${this.short(q.wallet)}.` : " There's no wallet for it, so it can only be refused."}`),
        el("div", { class: "button-row" }, q.url ? this.page(q.url, "Open the page to sign") : q.wallet ? pay(q) : null, refuse(q)))) : [el("p", { class: "muted" }, "None.")]),
      el("h3", {}, "The reward fund"),
      el("p", {}, `${money(b.fund)} is free. Another ${money(b.aside)} is set aside for evaluations being traded now.`),
      this.live ? el("p", { class: "muted" }, "Only record money that's really in your wallet. Together it has to hold this fund and everyone's balances.") : null,
      el("p", { class: "muted" }, `The firm pays rewards from this. Fees never go into it. Each evaluation sets aside its reward before it starts, and can't start without it. The biggest, ${money(this.data.mostFee)} with ${Math.max(...GROUPS)} traders, needs ${money(evaluationFor(this.data.mostFee, Math.max(...GROUPS)).shared)}.`),
      this.fill(),
      el("h3", {}, "The books"),
      this.table(["Reward fund", "Amount"], [["Put in by you", b.filled], ["Paid in rewards", b.rewards], ["Set aside now", b.aside], ["Free", b.fund]].map(([name, n]) => [name, money(n)])),
      this.table(["Everything else", "Amount"], [["Added by people", b.added], ["In people's balances", b.balances], ["Fees for evaluations being traded", b.held], [`Fees the firm has earned, from ${b.evaluations} ${b.evaluations === 1 ? "evaluation" : "evaluations"}`, b.fees], ["Waiting to be sent", b.leaving], ["Sent out", b.out]].map(([name, n]) => [name, money(n)])),
      el("p", { class: b.off || b.wrong ? "error" : "message" }, b.off || b.wrong ? `The books are off by ${money(b.off)}. Stop and find out why.` : "Everything adds up."),
      el("h3", {}, "People in this section"), this.table(["Name", "Balance"], b.people.map((p) => [p.name, money(p.balance)]), "Nobody yet."));
  },
};
// Logging in or out in another tab.
addEventListener("account", () => { if (Online.on && !Online.account) Checkout.open(); });
document.addEventListener("DOMContentLoaded", () => Checkout.open());
