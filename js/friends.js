// Playing a friend by link. relay.js carries the messages. Whoever made the
// invite starts the match and picks the chart's seed. After that each page runs
// its own copy of the chart and tells the other its score.
//
// The fee and the reward are the same as in any other evaluation.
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
  fee: 0,
  theirs: 0, // their score so far
  final: false, // whether that is their last one
  theyMet: false, // whether they met every rule
  gone: false, // whether they left while we were still trading
  sent: 0,
  agreed: false, // whether you said yes to the next match, so a fee is never charged without it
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
    if (Date.now() - this.line.last[this.conn] > (match?.friend && !this.final ? this.QUIET : this.PATIENCE)) this.missing();
  },
  // Once their score is final, or you are over the loss limit, your own
  // evaluation can finish without them.
  missing() {
    if (!match?.friend || !(this.final || match.me.broke)) { this.lost(); return; }
    Object.assign(this, { final: true, gone: true });
    this.end();
    this.settle();
  },
  // What the other page is told if this one closes.
  ifClosed() { if (this.line && this.conn) this.line.prepare({ t: "left", over: !match?.friend || match.over }, this.conn); },
  cleanName: (name) => (typeof name === "string" && !Profile.problem(name) ? name : "Your friend"),
  cleanFee: (fee) => Number.isInteger(fee) && fee >= 1 && fee <= Wallet.MOST,

  // ---------- Making an invite ----------

  async invite(fee) {
    this.end();
    this.code = [...crypto.getRandomValues(new Uint8Array(24))].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");
    this.host = true;
    this.fee = fee;
    this.waiting();
    showOnly("friend-room");
    await this.open((message, from) => {
      if (from === this.conn) { this.hear(message); return; }
      if (message.t === "here") this.line.send({ t: "here" }, from, { quick: true }); // still deciding
      if (message.t === "ask") this.line.send({ t: "info", name: Profile.data.name, fee: this.fee, full: !!this.conn }, from);
      if (message.t === "sit") {
        if (this.conn) { this.line.send({ t: "full" }, from); return; }
        this.conn = from;
        this.name = this.cleanName(message.name);
        this.ifClosed();
        this.ready();
      }
    });
  },
  reward() {
    const { payout, reward } = evaluationFor(this.fee);
    return `If you pass, ${money(reward)} goes to your wallet in demo credits. That's ${SHARE * 100}% of the ${money(payout)} payout.`;
  },
  waiting() {
    const link = new URL(`play.html#friend=${this.code}`, location.href).href;
    const field = el("input", { type: "text", value: link, readOnly: true, "aria-label": "Invite link", onclick: () => field.select() });
    const copied = el("p", { class: "muted", role: "status" });
    const copy = el("button", { type: "button", class: "button red", onclick: () => navigator.clipboard.writeText(link).then(
      () => { copied.textContent = "Copied. Now send it to your friend."; },
      () => { field.select(); copied.textContent = "Copy the link from the box."; }) }, "Copy link");
    const share = navigator.share ? el("button", { type: "button", class: "button secondary", onclick: () => navigator.share({ title: "Take a trading evaluation with me on DualTrading", url: link }).catch(() => {}) }, "Share") : null;
    this.say("Invite a friend", [
      el("p", {}, `Send this link to one friend. You each take the same ${money(this.fee)} evaluation, on the same hidden chart. ${this.reward()}`),
      el("div", { class: "invite-link" }, field, copy, share), copied,
      el("p", { role: "status", id: "invite-state" }, "Getting the link ready."),
    ], "Cancel the invite");
  },
  ready() {
    Sound.play("choose");
    document.title = `${this.name} is ready: DualTrading`;
    const go = el("button", { type: "button", class: "button red big", onclick: () => this.begin() }, "Start the evaluation");
    this.say(`${this.name} is ready`, [el("p", {}, `Your fee is ${money(this.fee)}. ${this.reward()} The 2-minute clock starts for both of you when you press Start.`), go], "Cancel");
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
    if (message.full) { this.stop("That invite is taken", "Someone else has already joined it. Ask your friend for a new link."); return; }
    if (!this.cleanFee(message.fee)) { this.stop("That invite isn't valid", "Ask your friend for a new link."); return; }
    this.name = this.cleanName(message.name);
    this.fee = message.fee;
    const left = Wallet.read().balance - this.fee, terms = evaluationFor(this.fee);
    const title = `${this.name} invited you to an evaluation`;
    if (left < 0) {
      this.say(title, [el("p", {}, `The fee for this evaluation is ${money(this.fee)}, and you have ${money(Wallet.read().balance)} in demo credits. Add more, then open the link again.`), el("a", { class: "button", href: "wallet.html" }, "Add demo credits")], "No thanks");
      return;
    }
    const join = el("button", { type: "button", class: "button red big", onclick: () => {
      this.agreed = true;
      this.send({ t: "sit", name: Profile.data.name });
      this.say("You're in", [el("p", { role: "status" }, `Waiting for ${this.name} to start. The 2-minute clock starts for both of you at once.`)], "Leave");
    } }, `Buy for ${money(this.fee)}`);
    this.say(title, [
      el("p", {}, `The fee is ${money(this.fee)} in demo credits, which leaves you ${money(left)}. ${this.reward()}`),
      el("p", {}, `You each get a simulated ${money(terms.account)} account. To pass, make ${money(terms.target)} in 2 minutes without ever losing more than ${money(terms.loss)}, in at least ${terms.trades} trades. If you both do that, the higher profit passes. `, el("a", { href: "rules.html" }, "All the rules")), join,
    ], "No thanks");
    join.focus();
  },

  // ---------- The match ----------

  hear(message) {
    const playing = !!match?.friend;
    const score = Number.isFinite(message.v) && Math.abs(message.v) < 1e9 ? cents(message.v) : null;
    if (message.t === "info" && !this.host && !this.fee) this.invited(message);
    else if (message.t === "full") this.stop("That invite is taken", "Someone else has already joined it. Ask your friend for a new link.");
    else if (message.t === "go" && !this.host && this.agreed && !match && Number.isInteger(message.seed)) this.play(message.seed);
    else if (message.t === "score" && playing && !this.final && score !== null) this.theirs = score;
    else if (message.t === "final" && playing && score !== null) { this.theirs = score; this.final = true; this.theyMet = message.met === true; this.settle(); }
    else if (message.t === "left" && playing && !this.final && !message.over) this.left();
    else if (message.t === "left" && playing && this.final) { this.gone = true; this.end(); }
    else if (message.t === "left" && !playing) this.lost();
    else if (message.t === "again") { this.yes.them = true; this.rematch(); }
    else if (message.t === "short" && !playing) this.stop("Not enough credits", `${this.name} doesn't have enough demo credits for this evaluation.`);
  },
  // They left early. You carry on, and pass if you meet the rules.
  left() {
    Object.assign(this, { final: true, theyMet: false, gone: true });
    this.end();
    if (match.over) this.settle(); else updatePosition(`${this.name} left. Meet the rules and you pass.`);
  },
  // Only the page that made the invite starts matches.
  begin() {
    if (!this.conn || match) return;
    if (Wallet.read().balance < this.fee) { this.stop("Not enough credits", "You don't have enough demo credits for this evaluation. Add more on the Wallet page."); return; }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    this.send({ t: "go", seed });
    this.play(seed);
  },
  play(seed) {
    if (Wallet.read().balance < this.fee) { this.send({ t: "short" }); this.stop("Not enough credits", "You don't have enough demo credits for this evaluation. Add more on the Wallet page."); return; }
    document.title = "Trade: DualTrading";
    Object.assign(this, { theirs: 0, final: false, theyMet: false, gone: false, sent: 0, agreed: false, yes: { me: false, them: false } });
    Wallet.change(-this.fee);
    start({ fee: this.fee, seed: seed >>> 0, friend: { name: this.name } });
    this.ifClosed();
  },
  score(mine) {
    if (Date.now() - this.sent < 500) return;
    this.sent = Date.now();
    this.send({ t: "score", v: mine }, { quick: true });
  },
  // Your last score, and whether you met every rule.
  tell(mine, met) { this.send({ t: "final", v: mine, met }); },
  finished(mine, met) {
    this.tell(mine, met);
    this.settle();
    this.ifClosed();
    const waited = match;
    setTimeout(() => { if (match && match === waited) this.missing(); }, this.QUIET);
  },
  settle() {
    if (!match?.over || !this.final) return;
    endMatch();
    this.ifClosed();
    if (this.gone) this.lost(); // nobody there to go again with
    else if (this.yes.them) this.rematch();
  },
  leave() { if (match?.friend) this.end(); },

  // ---------- Afterwards ----------

  again() { this.yes.me = this.agreed = true; this.send({ t: "again" }); this.rematch(); },
  rematch() {
    if (this.host && this.yes.me && this.yes.them) { this.begin(); return; }
    const news = $("friend-news");
    if (!news) return;
    news.textContent = this.yes.me ? `Waiting for ${this.name}.` : `${this.name} wants to go again.`;
  },
  // The line closed before their final score, so the evaluation is off.
  lost() {
    const { name } = this, fee = match?.fee ?? this.fee;
    this.end();
    if (match?.friend) {
      Wallet.change(fee);
      cleanUp();
      this.stop("The connection dropped", `You lost the connection to ${name}, so the evaluation is off. Your ${money(fee)} fee is back in your wallet.`);
    } else if (finish) {
      const news = $("friend-news");
      if (news) news.textContent = `${name} has left.`;
      document.querySelector(".again:not([data-short])")?.replaceChildren("Choose an evaluation");
    } else this.stop("Your friend has left", "Make a new invite, or ask them for a new link.");
  },
  // Closes the connection and forgets the invite.
  end() {
    clearInterval(this.watch);
    this.send({ t: "left", over: !match?.friend || match.over });
    this.line?.close();
    Object.assign(this, { code: "", host: false, line: null, conn: "", fee: 0, agreed: false, yes: { me: false, them: false } });
  },

  // ---------- The page ----------

  say(title, parts, cancel) {
    $("friend-room").replaceChildren(el("h1", {}, title), el("div", { class: "panel friend-panel" }, ...parts.filter(Boolean)),
      el("p", {}, el("button", { type: "button", class: "link-button", onclick: () => { this.end(); document.title = "Trade: DualTrading"; openRoom(""); } }, cancel)));
  },
  stop(title, why) {
    this.end();
    document.title = "Trade: DualTrading";
    closeFinish();
    this.say(title, [el("p", { role: "alert" }, why)], "Back to the lobby");
    history.replaceState(null, "", location.pathname);
    showOnly("friend-room");
  },
};
$("invite").addEventListener("click", () => {
  if (!chartReady()) return;
  const fee = Number(new FormData($("lobby-form")).get("fee"));
  if (Wallet.read().balance < fee) { $("lobby-error").textContent = "You don't have enough demo credits. Pick a smaller evaluation, or add more on the Wallet page."; return; }
  Friend.invite(fee);
});
addEventListener("pagehide", () => Friend.line?.sayGoodbye());
