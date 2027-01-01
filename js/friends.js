// Playing a friend by link. relay.js carries the messages. Whoever made the
// invite starts the match and picks the chart's seed. After that each page runs
// its own copy of the chart and tells the other its score.
//
// A browser can't be trusted with any of this, so it is for demo credits only.
// Everything a friend's page sends is checked and shown as plain text.
const Friend = {
  QUIET: 20000, // how long without any news in a match before it is off
  PATIENCE: 75000, // the same, outside a match. A phone pauses a page while you are in another app
  WAITING: "Waiting for your friend. Keep this page open, because the link stops working when you close it.",
  code: "", // the invite we made or opened
  host: false,
  line: null,
  conn: "", // the other page, once someone has answered
  name: "",
  stake: 0,
  theirs: 0, // their score so far
  final: false, // whether that is their last one
  sent: 0,
  agreed: false, // whether you said yes to the next match, so a stake is never taken without it
  yes: { me: false, them: false }, // who wants to play again

  // ---------- Connecting ----------

  send(message, options) { if (this.line && this.conn) this.line.send(message, this.conn, options); },
  // Opens the line, unless the invite was dropped in the meantime.
  async open(hear) {
    const { code } = this;
    const line = await Line.open(code, this.host, (message, from) => { if (this.line === line) hear(message, from); });
    if (this.code !== code) { line.close(); return false; }
    this.line = line;
    clearInterval(this.watch);
    this.watch = setInterval(() => this.look(), 2000);
    return true;
  },
  // Lets the other page know we're here, and notices when it isn't.
  look() {
    const state = $("invite-state");
    if (state) state.textContent = this.line.up ? this.WAITING : "This page can't reach the connection service. Check your internet, or turn off any VPN or blocker. It will keep trying.";
    if (!this.conn) return;
    this.send({ t: "here" }, { quick: true });
    if (Date.now() - this.line.last[this.conn] > (match?.friend ? this.QUIET : this.PATIENCE)) this.lost();
  },
  // What the other page is told if this one closes.
  ifClosed() { if (this.line && this.conn) this.line.prepare({ t: "left", over: !match?.friend || match.over }, this.conn); },
  cleanName: (name) => (typeof name === "string" && !Profile.problem(name) ? name : "Your friend"),
  cleanStake: (stake) => Number.isInteger(stake) && stake >= 1 && stake <= Wallet.MOST,

  // ---------- Making an invite ----------

  async invite(stake) {
    this.end();
    this.code = [...crypto.getRandomValues(new Uint8Array(24))].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");
    this.host = true;
    this.stake = stake;
    this.waiting();
    showOnly("friend-room");
    await this.open((message, from) => {
      if (from === this.conn) { this.hear(message); return; }
      if (message.t === "here") this.line.send({ t: "here" }, from, { quick: true }); // still deciding
      if (message.t === "ask") this.line.send({ t: "info", name: Profile.data.name, stake: this.stake, full: !!this.conn }, from);
      if (message.t === "sit") {
        if (this.conn) { this.line.send({ t: "full" }, from); return; }
        this.conn = from;
        this.name = this.cleanName(message.name);
        this.ifClosed();
        this.ready();
      }
    });
  },
  waiting() {
    const link = new URL(`play.html#friend=${this.code}`, location.href).href;
    const field = el("input", { type: "text", value: link, readOnly: true, "aria-label": "Invite link", onclick: () => field.select() });
    const copied = el("p", { class: "muted", role: "status" });
    const copy = el("button", { type: "button", class: "button red", onclick: () => navigator.clipboard.writeText(link).then(
      () => { copied.textContent = "Copied. Now send it to your friend."; },
      () => { field.select(); copied.textContent = "Copy the link from the box."; }) }, "Copy link");
    const share = navigator.share ? el("button", { type: "button", class: "button secondary", onclick: () => navigator.share({ title: "Trade against me on DualTrading", url: link }).catch(() => {}) }, "Share") : null;
    this.say("Invite a friend", [
      el("p", {}, `Send this link to one friend. You each put in ${money(this.stake)} in demo credits, and the winner takes ${money(this.stake * 2)}.`),
      el("div", { class: "invite-link" }, field, copy, share), copied,
      el("p", { role: "status", id: "invite-state" }, "Getting the link ready."),
    ], "Cancel the invite");
  },
  ready() {
    Sound.play("choose");
    document.title = `${this.name} is ready: DualTrading`;
    const go = el("button", { type: "button", class: "button red big", onclick: () => this.begin() }, "Start the match");
    this.say(`${this.name} is ready`, [el("p", {}, `${money(this.stake)} each, winner takes ${money(this.stake * 2)}. The 2-minute clock starts for both of you when you press Start.`), go], "Cancel");
    go.focus();
  },

  // ---------- Opening one ----------

  async visit(code) {
    if (code === this.code) { showOnly("friend-room"); return; }
    this.end();
    this.code = code;
    this.host = false;
    this.say("Finding your friend", [el("p", { role: "status" }, "Connecting. This can take a few seconds.")], "Cancel");
    showOnly("friend-room");
    // Not a dead end: the inviter's page may be asleep while they're in another app.
    setTimeout(() => {
      if (this.code !== code || this.conn) return;
      const up = this.line?.up;
      this.say(up ? "Still looking for your friend" : "Trouble connecting", [el("p", { role: "status" }, up
        ? "You're connected, but your friend's page isn't answering. Ask them to open their invite page and keep it on screen. This page will join by itself. If they closed it, you'll need a new link."
        : "This page can't reach the connection service. Check your internet, or turn off any VPN or blocker. It will keep trying.")], "Cancel");
    }, 12000);
    if (await this.open((message, from) => {
      if (!this.conn && message.t === "info") { this.conn = from; this.ifClosed(); }
      if (from === this.conn) this.hear(message);
    })) this.ask();
  },
  // Asks until someone answers.
  ask() {
    if (!this.line || this.conn || this.host) return;
    this.line.send({ t: "ask" }, "", { quick: true });
    setTimeout(() => this.ask(), 1500);
  },
  invited(message) {
    if (message.full) { this.stop("That match is taken", "Someone else has already joined it. Ask your friend for a new link."); return; }
    if (!this.cleanStake(message.stake)) { this.stop("That invite isn't valid", "Ask your friend for a new link."); return; }
    this.name = this.cleanName(message.name);
    this.stake = message.stake;
    const left = Wallet.read().balance - this.stake;
    const title = `${this.name} wants to trade against you`;
    if (left < 0) {
      this.say(title, [el("p", {}, `The stake is ${money(this.stake)}, and you have ${money(Wallet.read().balance)} in demo credits. Add more, then open the link again.`), el("a", { class: "button", href: "wallet.html" }, "Add demo credits")], "No thanks");
      return;
    }
    const join = el("button", { type: "button", class: "button red big", onclick: () => {
      this.agreed = true;
      this.send({ t: "sit", name: Profile.data.name });
      this.say("You're in", [el("p", { role: "status" }, `Waiting for ${this.name} to start. The 2-minute clock starts for both of you at once.`)], "Leave");
    } }, `Play for ${money(this.stake)}`);
    this.say(title, [
      el("p", {}, `You each put in ${money(this.stake)} in demo credits. The winner takes ${money(this.stake * 2)}. If you lose, you'd have ${money(left)} left.`),
      el("p", {}, "Same hidden chart, 2 minutes, each at your own pace."), join,
    ], "No thanks");
    join.focus();
  },

  // ---------- The match ----------

  hear(message) {
    const playing = !!match?.friend;
    const score = Number.isFinite(message.v) && Math.abs(message.v) < 1e9 ? Math.round(message.v) : null;
    if (message.t === "info" && !this.host && !this.stake) this.invited(message);
    else if (message.t === "full") this.stop("That match is taken", "Someone else has already joined it. Ask your friend for a new link.");
    else if (message.t === "go" && !this.host && this.agreed && !match && Number.isInteger(message.seed)) this.play(message.seed);
    else if (message.t === "score" && playing && !this.final && score !== null) this.theirs = score;
    else if (message.t === "final" && playing && score !== null) { this.theirs = score; this.final = true; this.settle(); }
    else if (message.t === "left" && playing && !message.over && !match.over) { this.end(); endMatch({ gone: true }); }
    else if (message.t === "left" && !playing) this.lost();
    else if (message.t === "again" && !match) { this.yes.them = true; this.rematch(); }
    else if (message.t === "short" && !playing) this.stop("Not enough credits", `${this.name} doesn't have enough demo credits for this stake.`);
  },
  // Only the page that made the invite starts matches.
  begin() {
    if (!this.conn || match) return;
    if (Wallet.read().balance < this.stake) { this.stop("Not enough credits", "You don't have enough demo credits for this stake. Add more on the Wallet page."); return; }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.send({ t: "go", seed });
    this.play(seed);
  },
  play(seed) {
    if (Wallet.read().balance < this.stake) { this.send({ t: "short" }); this.stop("Not enough credits", "You don't have enough demo credits for this stake. Add more on the Wallet page."); return; }
    document.title = "Play: DualTrading";
    Object.assign(this, { theirs: 0, final: false, sent: 0, agreed: false, yes: { me: false, them: false } });
    Wallet.change(-this.stake);
    start({ stake: this.stake, seed: seed >>> 0, friend: { name: this.name } });
    this.ifClosed();
  },
  score(mine) {
    if (Date.now() - this.sent < 500) return;
    this.sent = Date.now();
    this.send({ t: "score", v: mine }, { quick: true });
  },
  finished(mine) {
    this.send({ t: "final", v: mine });
    this.settle();
    this.ifClosed();
    const waited = match;
    setTimeout(() => { if (match && match === waited) this.lost(); }, this.QUIET);
  },
  settle() { if (match?.over && this.final) { endMatch(); this.ifClosed(); } },
  leave() { if (match?.friend) this.end(); },

  // ---------- Afterwards ----------

  again() { this.yes.me = this.agreed = true; this.send({ t: "again" }); this.rematch(); },
  rematch() {
    if (this.host && this.yes.me && this.yes.them) { this.begin(); return; }
    const news = $("friend-news");
    if (!news) return;
    news.textContent = this.yes.me ? `Waiting for ${this.name}.` : `${this.name} wants to play again.`;
  },
  // The line closed. A match can't be settled without both scores, so it's off.
  lost() {
    const { name, stake } = this;
    this.end();
    if (match?.friend) {
      Wallet.change(stake);
      cleanUp();
      this.stop("The connection dropped", `You lost the connection to ${name}, so the match is off. Your ${money(stake)} is back in your wallet.`);
    } else if (finish) {
      const news = $("friend-news");
      if (news) news.textContent = `${name} has left.`;
      if (Wallet.read().balance >= stake) document.querySelector(".again")?.replaceChildren("Choose a match");
    } else this.stop("Your friend has left", "Make a new invite, or ask them for a new link.");
  },
  // Closes the connection and forgets the invite.
  end() {
    clearInterval(this.watch);
    this.send({ t: "left", over: !match?.friend || match.over });
    this.line?.close();
    Object.assign(this, { code: "", host: false, line: null, conn: "", stake: 0, agreed: false, yes: { me: false, them: false } });
  },

  // ---------- The page ----------

  say(title, parts, cancel) {
    $("friend-room").replaceChildren(el("h1", {}, title), el("div", { class: "panel friend-panel" }, ...parts.filter(Boolean)),
      el("p", {}, el("button", { type: "button", class: "link-button", onclick: () => { this.end(); document.title = "Play: DualTrading"; openRoom(""); } }, cancel)));
  },
  stop(title, why) {
    this.end();
    document.title = "Play: DualTrading";
    closeFinish();
    this.say(title, [el("p", { role: "alert" }, why)], "Back to the lobby");
    history.replaceState(null, "", location.pathname);
    showOnly("friend-room");
  },
};
$("invite").addEventListener("click", () => {
  if (!chartReady()) return;
  const stake = Number(new FormData($("lobby-form")).get("stake"));
  if (Wallet.read().balance < stake) { $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller stake, or add more on the Wallet page."; return; }
  Friend.invite(stake);
});
addEventListener("pagehide", () => Friend.line?.sayGoodbye());
