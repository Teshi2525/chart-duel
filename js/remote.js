// Evaluations run by the server (online.js). The server holds the price, every
// order and every score. This shows what it says and sends what you press.
//
// One answer stays open at /api/stream, with a message on each line. "place" is
// where the server has you: nowhere, waiting for others, looking at an offer, in
// a friend's invite, or in an evaluation. The page always follows it, so closing
// it, losing the connection or opening another tab can't get it out of step.
const Remote = {
  place: null, // null until the server has answered
  up: false, // whether the stream is working
  offset: 0, // how far this device's clock is from the server's
  heard: 0,
  opening: 0, // the evaluation being opened, while its chart gets ready
  quitting: false, // you pressed the button, so there's nothing to explain
  queue: Promise.resolve(), // orders go one at a time, so they arrive in order
  sending: false, // a stop or target is on its way
  dirty: false, // and it has moved again since

  now() { return Date.now() + this.offset; },

  // ---------- The connection ----------

  // What the page shows, once someone is logged in.
  open() {
    this.connect();
    if (this.place) { this.route(true); return; }
    this.say("Connecting", [el("p", { role: "status", id: "connect-news" }, "Finding our server. This can take a few seconds.")],
      "Use the practice chart instead", () => { if (chartReady()) start({ free: true }); });
  },
  async connect() {
    if (this.running) return;
    this.running = true;
    let pause = 500;
    while (Account.open) {
      if (await this.listen()) pause = 500;
      this.up = false;
      if (!Account.open) break;
      if ($("connect-news")) $("connect-news").textContent = "Our server isn't answering. Check your internet connection. This page keeps trying.";
      await new Promise((resolve) => setTimeout(resolve, pause));
      pause = Math.min(10000, pause * 2);
    }
    this.running = false;
    this.place = null;
  },
  // Reads the stream until it ends. True if anything came through.
  async listen() {
    const stop = this.stop = new AbortController();
    const watch = setInterval(() => { if (Date.now() - this.heard > 35000) stop.abort(); }, 5000); // it says something every 15 seconds
    this.heard = Date.now();
    let worked = false;
    try {
      const response = await fetch(`${Online.url}/api/stream`, { headers: { Authorization: `Bearer ${Online.token}` }, signal: stop.signal });
      if (response.status === 401) { Online.forget(); return false; }
      if (!response.ok) return false;
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      for (let rest = "";;) {
        const { value, done } = await reader.read();
        if (done) return worked;
        this.heard = Date.now();
        const lines = (rest + value).split("\n");
        rest = lines.pop();
        for (const line of lines) {
          worked = this.up = true;
          try { this.hear(JSON.parse(line)); } catch (error) { console.error(error); }
        }
      }
    } catch { return worked; } finally { clearInterval(watch); }
  },
  hear(message) {
    if (message.now) this.offset = message.now - Date.now();
    if (message.t === "place") { this.at(message); return; }
    if (message.t === "result") { this.result(message); return; }
    if (message.t === "void") { this.calledOff(); return; }
    if (!match?.online) return;
    if (message.t === "price") {
      match.last = message.price;
      match.brackets.follow();
    }
    if (message.t === "you") this.apply(message.you);
    if (message.t === "news") this.closed(message);
    if (message.t === "scores") this.scores(message.traders);
    if (message.t === "ending") this.ending(message);
  },

  // ---------- Following the server ----------

  at(place) {
    const before = this.place?.kind;
    this.place = place;
    const { account } = Online;
    if (account && (place.balance !== account.balance || place.cash?.balance !== account.cash?.balance)) Online.take({ balance: place.balance, cash: place.cash });
    this.route(before !== place.kind, before);
  },
  // fresh: whether to draw the page again even if you're nowhere in particular.
  route(fresh, before = "") {
    const { place } = this, { kind } = place;
    if (kind === "match") { this.begin(place.match); return; }
    if (this.quitting) return;
    if (match && !match.online) return; // the practice chart
    if (match || (kind === "none" && Online.playing)) { this.missed(match?.id ?? Online.playing); return; }
    if (kind === "none" && (!fresh || (finish && before))) return;
    closeFinish();
    Larger.close();
    if (kind === "room") { this.room(place.room); return; }
    if (kind === "offer" || (kind === "wait" && place.most >= HIGH_FROM)) { Larger.follow(place); return; }
    if (kind === "wait") { this.waiting(place); return; }
    const why = { room: ["The invite has ended", "Whoever made it closed it, or nobody started within 30 minutes. You haven't been charged."],
      wait: ["You've stopped looking", "The connection dropped for too long, so you lost your place. You haven't been charged."],
      offer: ["That evaluation is off", "You or the other trader didn't agree in time. You haven't been charged."] }[before];
    if (why) this.say(why[0], [el("p", { role: "status" }, why[1])], "Choose an evaluation", () => openRoom(location.hash === "#larger" ? "#larger" : ""));
    else this.home();
  },
  // Nowhere in particular, so it's up to the address.
  home() {
    const test = this.fromCheckout();
    if (test) { this.test(test); return; }
    const code = location.hash.match(/^#friend=([a-z0-9]{6,40})$/)?.[1];
    if (code && !Online.live) this.visit(code);
    else if (location.hash === "#larger" && !Online.live) Larger.open();
    else showOnly("lobby");
  },
  // An evaluation chosen in the private checkout (js/checkout.js), once.
  fromCheckout() {
    try {
      const test = JSON.parse(sessionStorage.getItem("dualtrading-test"));
      sessionStorage.removeItem("dualtrading-test");
      return test;
    } catch { return null; }
  },
  test({ fee, size, market }) {
    const tell = (text) => { if (text) this.say("Your test evaluation", [el("p", { role: "status" }, text)], "Back to the test checkout", () => { location.href = "checkout.html"; }); };
    tell("Getting it ready.");
    this.go("wait", { fee, size, market, money: "cash" }, tell, market);
  },
  // Asks for something that moves you, and follows the answer. Anything that can
  // start an evaluation gives its market, so no fee is taken before this page has
  // its own prices to draw.
  async go(path, body, failed, market = "") {
    if (market && !Live.markets[market].ok(Live.now())) {
      failed("Getting live prices. This can take a few seconds.");
      if (!(await Live.ready(market)) || !window.LightweightCharts) { failed("Live prices or the chart aren't coming through. Check your internet connection and try again. You haven't been charged."); return; }
      failed("");
    }
    try { this.at(await Online.ask(path, body)); } catch (error) { failed(error.message); }
  },
  async quit() {
    this.quitting = true;
    try { await Online.ask("leave", {}); } catch (error) { this.quitting = false; $("lobby-error").textContent = error.message; return false; }
    this.quitting = false;
    this.place = { kind: "none" };
    return true;
  },

  // ---------- Starting ----------

  lobby(text) {
    closeFinish();
    showOnly("lobby");
    $("lobby-error").textContent = text;
  },
  // From the lobby: against practice bots at once, or when enough people are here.
  buy({ fee, size }, people = withPeople()) {
    $("lobby-error").textContent = "";
    const { market } = Layout.data;
    if (people) this.go("wait", { fee, size, market }, (text) => this.lobby(text), market);
    else this.go("practice", { fee, size, market, bots: others.map((r) => r.name) }, (text) => this.lobby(text), market);
  },
  // The same kind again, from the result.
  again(mode, terms) {
    closeFinish();
    if (terms.test) { this.test({ ...terms, market: this.lastMarket }); return; }
    if (mode === "friends") this.go("rooms/again", {}, (text) => this.lobby(text));
    else this.buy(terms, mode === "people");
  },
  waiting({ most: fee, size, market, money: kind }) {
    const test = kind === "cash" && !Online.live;
    const bots = test || Online.live ? null : el("button", { type: "button", class: "button", onclick: async () => { if (await this.quit()) this.buy({ fee, size }, false); } }, "Use practice bots instead");
    this.say(size > 2 ? `Looking for ${size - 1} traders` : "Looking for a trader", [
      el("p", { role: "status" }, `Waiting for ${size > 2 ? `${size - 1} other people who want` : "someone else who wants"} a ${money(fee)} evaluation on ${MARKETS[market].label}. It starts as soon as they're here, and your ${money(fee)} ${test ? "test " : ""}fee is taken then. Keep this page open.`),
      bots,
    ], "Stop looking", async () => { if (await this.quit()) { if (test) location.href = "checkout.html"; else openRoom(""); } });
  },
  // Opens the evaluation the server has started, or comes back to it.
  async begin(show) {
    if (match?.id === show.id) { this.sync(show); return; }
    if (this.opening === show.id) return;
    this.opening = Online.playing = show.id;
    Online.save();
    Larger.close();
    if (!Live.markets[show.market].ok(Live.now())) {
      closeFinish();
      this.say("Your evaluation is open", [el("p", { role: "status" }, "Getting the chart, then you'll be in it.")], "Menu", () => { location.href = "index.html#menu"; });
    }
    const over = () => this.place?.kind !== "match" || this.place.match.id !== show.id; // it has ended since
    while (!(await Live.ready(show.market, 10000)) || !window.LightweightCharts) {
      if (over()) break;
      closeFinish();
      this.say("The chart isn't loading", [el("p", { role: "alert" }, "Your evaluation is still running. Check your internet connection. This page keeps trying.")], "Refresh the page", () => location.reload());
      if (!window.LightweightCharts) return; // only a refresh brings it
    }
    this.opening = 0;
    if (over()) return;
    if (match) cleanUp();
    const now = this.place.match;
    this.lastMarket = now.market;
    start({ fee: now.fee, size: now.size, high: now.fee >= HIGH_FROM, marketId: now.market, starts: now.starts, online: now });
    document.title = "Your evaluation is open: DualTrading";
    this.sync(now);
  },
  rivals: (traders) => traders.filter((t) => !t.you).map((t) => ({ name: t.name, bot: !!t.bot, score: t.score ?? 0, met: false, gone: t.left })),
  sync(show) {
    Object.assign(match, { starts: show.starts, ends: show.ends });
    this.scores(show.traders);
    if (show.ending) Object.assign(match, { end: show.ending.you ? "you" : "them" });
    this.apply(show.you);
    Ending.show();
  },

  // ---------- Trading ----------

  // Your side of it, as the server has it.
  apply(you) {
    if (!match?.online) return;
    const { me, brackets } = match, { position, average, banked, trades, broke } = you;
    Object.assign(me, { position, average, banked, trades, broke });
    Object.assign(match, { last: you.price, locked: you.locked });
    brackets.changed();
    if (!this.sending) Object.assign(brackets, { stop: you.stop, target: you.target, trail: you.trail });
    updatePosition();
    updateScores();
  },
  // A stop, a target or the loss limit has closed your trade.
  closed({ news, you }) {
    const before = match.me.banked;
    this.apply(you);
    for (const what of news) if (what === "limit") overLimit(); else bracketClosed(what, you.banked - before);
  },
  scores(traders) {
    const others = traders.filter((t) => !t.you);
    match.rivals.forEach((r, i) => { Object.assign(r, { score: others[i].score ?? 0, gone: others[i].left }); });
  },
  send(work) { this.queue = this.queue.then(work).catch((error) => { if (match?.online) updatePosition(error.message); }); },
  order(side) {
    const quantity = clampQuantity($("quantity").value);
    this.send(async () => {
      if (!match?.online) return;
      updatePosition("Order sent. It fills in half a second.");
      const before = match.me.position, you = await Online.ask("match/order", side ? { side, quantity } : { side });
      if (you.position !== before) Sound.play("trade", Math.sign(you.position - before));
      this.apply(you);
    });
  },
  // You moved a stop or a target. While one is being sent, only the newest waits.
  levels() {
    if (this.sending) { this.dirty = true; return; }
    this.sending = true;
    this.send(async () => {
      let you = null;
      try {
        do {
          this.dirty = false;
          if (!match?.online) return;
          const { stop, target, trail } = match.brackets;
          you = await Online.ask("match/levels", { stop, target, trail: trail !== null });
        } while (this.dirty);
      } finally { this.sending = false; }
      this.apply(you);
    });
  },
  // Runs five times a second while you're in one.
  step() {
    const now = this.now(), ok = this.up && match.market.ok(Live.now());
    $("feed-news").textContent = this.up ? "Waiting for live prices. You can't trade until they're back." : "Reconnecting to our server. Your evaluation carries on, and your stop loss and take profit still work.";
    $("feed-news").hidden = ok;
    if (match.ok !== ok || match.begun !== now >= match.starts) { Object.assign(match, { ok, begun: now >= match.starts }); updatePosition(); }
    updateScores();
    if (now < match.ends) return;
    match.over = true;
    updatePosition("Time's up. Working out the result.");
  },

  // ---------- Ending ----------

  end(how) { this.send(async () => { if (match?.online) await Online.ask(how === "accept" ? "match/accept" : "match/end", {}); }); },
  ending({ you, ends, state }) {
    const fresh = !match.end;
    Object.assign(match, { end: you ? "you" : "them", ends });
    if (fresh) Sound.play("choose");
    if (fresh && !you && $("end-ask").open) $("end-ask").close();
    this.apply(state);
    Ending.show();
  },
  done() {
    Online.playing = 0;
    this.place = { kind: "none" };
    document.title = "Trade: DualTrading";
  },
  result(m) {
    const { rating: before, points: from } = Online.account;
    this.done();
    Online.take(m.account);
    if (match?.id !== m.match) { this.missed(m.match); return; }
    const { fee, size, high, mode, test } = match, { terms } = match.me;
    const rows = [...m.traders].sort((a, b) => b.score - a.score || (a.you ? -1 : 1)).map((t) => ({ ...t, name: t.you ? "You" : t.name, gone: t.left }));
    const you = rows.find((r) => r.you), rivals = rows.filter((r) => !r.you), top = rivals.find((r) => r.met) ?? null;
    showResult({
      result: m.result, left: false, broke: m.broke, terms, mine: you.score, theirs: rivals[0].score, rules: m.rules, met: you.met, top, tied: rows.filter((r) => r.result === "Tied").length,
      payout: m.payment, rival: rivals[0], rows, fee, size, high, friend: mode === "friends", mode, test, before, rating: m.account.rating, streak: m.account.streak, points: Pass.earned(from, from + m.gained),
      how: m.how === "agreed" ? "You both agreed to end early." : match.end ? `The 60 minutes after ${match.end === "you" ? "you" : rivals[0].name} asked to end ran out.` : "",
    });
  },
  async leave() {
    if (!(await this.quit())) { updatePosition("That didn't go through. Check your connection and try again."); return; }
    this.done();
    Online.save();
    if (!match?.online) return;
    const { fee, size, high, mode, me, test } = match;
    showResult({ result: "Lost", left: true, broke: me.broke, terms: me.terms, mine: myScore(), theirs: theirScore(), rules: null, met: false, top: null, tied: 0, payout: 0, rival: match.rivals[0], rows: [], fee, size, high, friend: mode === "friends", mode, test, how: "", rating: null, points: null });
  },
  calledOff() {
    const fee = match?.online ? match.fee : 0, purse = match?.test ? "test balance" : "wallet";
    if (match?.online) cleanUp();
    this.done();
    Online.refresh();
    this.say("That evaluation was called off", [el("p", { role: "alert" }, `Live prices stopped or something went wrong, so nobody can be judged. Your ${fee ? `${money(fee)} ` : ""}fee is back in your ${purse}.`)], "Choose an evaluation", () => openRoom(""));
  },
  // It ended while this page was closed or cut off.
  async missed(id) {
    if (match?.online) cleanUp();
    const { place } = this;
    this.done();
    this.place = place;
    Online.save();
    Online.refresh();
    if (place.kind !== "none") { this.route(true); return; } // already somewhere else
    let past = null;
    try { past = (await Online.ask("history")).find((m) => m.id === id); } catch { /* the Wallet page has it */ }
    if (match || this.place.kind !== "none") return;
    this.say("Your evaluation has ended", [el("p", { role: "status" }, past
      ? `${{ Won: "You passed", Lost: "You didn't pass", Tied: "You tied" }[past.result]} the ${money(past.fee)} evaluation, with a result of ${money(past.mine, true)}. ${past.change + past.fee > 0 ? `${money(past.change + past.fee)} is in your ${past.money === "cash" && !Online.live ? "test balance" : "wallet"}.` : ""}`
      : "It finished while this page was away, was left in another tab, or was called off with your fee returned."),
    el("a", { class: "button", href: "wallet.html" }, "See it in your wallet")], "Choose an evaluation", () => openRoom(""));
  },

  // ---------- Friends ----------

  invite(fee, size) { this.go("rooms", { fee, size, market: Layout.data.market }, (text) => this.lobby(text)); },
  // The invite you're in, yours or a friend's.
  room(room) {
    const { mine, code, fee, size, market, names, host } = room, group = size > 2, free = size - names.length;
    const go = el("button", { type: "button", class: "button red big", onclick: () => this.go("rooms/start", {}, (text) => { news.textContent = text; }, market) }, "Start the evaluation");
    const news = el("p", { class: "error", role: "alert" });
    const here = names.length > 1 ? `${names.length} of ${size} are in: ${names.join(", ")}.` : "Nobody has joined yet.";
    const cancel = async () => { if (await this.quit()) openRoom(""); };
    if (!mine) {
      this.say("You're in", [el("p", { role: "status" }, `${here} Waiting for ${host} to start. The ${lastsFor(fee)} start for everyone at once, and your ${money(fee)} fee is taken then.`)], "Leave", cancel);
      return;
    }
    this.say(group ? "Invite friends" : free ? "Invite a friend" : `${names[1]} is ready`, [
      free ? el("p", {}, `Send this link to ${group ? `up to ${size - 1} friends` : "one friend"}. You ${group ? "all" : "each"} take the same ${money(fee)} evaluation for ${lastsFor(fee)}, on the live ${MARKETS[market].label} price. ${rewardText(fee, size)}`) : null,
      ...(free ? inviteLink(code, group) : []),
      el("p", { role: "status" }, free ? `${here} Keep this page open.` : here),
      ...(names.length > 1 ? [el("p", {}, `Your fee is ${money(fee)}, taken when you press Start. ${free ? `Practice bots fill the other ${free === 1 ? "spot" : `${free} spots`}. ` : ""}The ${lastsFor(fee)} start for everyone at once.`), go] : []), news,
    ], "Cancel the invite", cancel);
    if (names.length > 1) document.title = `${names.length} of ${size} ready: DualTrading`;
  },
  async visit(code) {
    const back = () => openRoom("");
    this.say("Opening the invite", [el("p", { role: "status" }, "This can take a few seconds.")], "Cancel", back);
    let room;
    try { room = await Online.ask(`rooms?code=${code}`); } catch (error) { this.say("That invite can't be opened", [el("p", { role: "alert" }, error.message)], "Choose an evaluation", back); return; }
    if (this.place.kind !== "none" || match || location.hash !== `#friend=${code}`) return;
    const { host, fee, size, market, terms } = room;
    const [title, parts] = inviteOffer({ name: host, fee, size, market, terms }, () => this.go("rooms/join", { code, fee }, (text) => this.say("Joining", [el("p", { role: "alert" }, text)], "Choose an evaluation", back), market));
    this.say(title, parts, "No thanks", back);
  },

  // ---------- The page ----------

  say(title, parts, button, pressed) {
    $("friend-room").replaceChildren(el("h1", {}, title), el("div", { class: "panel friend-panel" }, ...parts.filter(Boolean)),
      el("p", {}, el("button", { type: "button", class: "link-button", onclick: pressed }, button)));
    document.title = "Trade: DualTrading";
    showOnly("friend-room");
  },
};
// A phone pauses the page while you're in another app, which can leave a dead connection.
document.addEventListener("visibilitychange", () => { if (!document.hidden && Remote.running && Date.now() - Remote.heard > 20000) Remote.stop.abort(); });
addEventListener("account", () => {
  if (!Online.on || Account.open) return;
  Remote.stop?.abort(); // logged out, here or somewhere else
  if (match?.online) cleanUp();
  if (!match && $("sign-in").hidden) showRoom();
});
