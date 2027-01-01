// Playing a friend by link. The two browsers connect straight to each other
// (WebRTC). The free PeerJS service only introduces them. Whoever made the
// invite starts the match and picks the chart's seed. After that each page runs
// its own copy of the chart and tells the other its score.
//
// A browser can't be trusted with any of this, so it is for demo credits only.
// Everything a friend's page sends is checked and shown as plain text.
const Friend = {
  PREFIX: "dualtrading-",
  QUIET: 12000, // how long to wait for a final score
  code: "", // the invite we made or opened
  host: false,
  peer: null,
  conn: null,
  name: "",
  stake: 0,
  theirs: 0, // their score so far
  final: false, // whether that is their last one
  sent: 0,
  agreed: false, // whether you said yes to the next match, so a stake is never taken without it
  yes: { me: false, them: false }, // who wants to play again

  // ---------- Connecting ----------

  library: null,
  loadPeer() {
    this.library ??= new Promise((done, fail) => {
      const script = el("script", { src: "vendor/peerjs.min.js", onload: () => done(), onerror: () => { this.library = null; script.remove(); fail(new Error("The connection software didn't load. Check your internet and try again.")); } });
      document.head.append(script);
    });
    return this.library;
  },
  async openPeer(id) {
    await this.loadPeer();
    const peer = id ? new Peer(id) : new Peer();
    try {
      await new Promise((done, fail) => {
        setTimeout(fail, 15000);
        peer.once("open", done);
        peer.once("error", fail);
      });
    } catch {
      peer.destroy();
      throw new Error("Couldn't connect. Check your internet and try again.");
    }
    peer.on("error", () => {}); // later trouble shows up as a closed connection
    return peer;
  },
  send(message, conn = this.conn) { if (conn?.open) conn.send(JSON.stringify(message)); },
  // Reads a message from the other page, or null if it isn't one.
  read(raw) {
    try {
      const message = typeof raw === "string" && raw.length < 500 ? JSON.parse(raw) : null;
      return message && typeof message === "object" ? message : null;
    } catch { return null; }
  },
  cleanName: (name) => (typeof name === "string" && !Profile.problem(name) ? name : "Your friend"),
  cleanStake: (stake) => Number.isInteger(stake) && stake >= 1 && stake <= Wallet.MOST,

  // ---------- Making an invite ----------

  async invite(stake) {
    this.end();
    const code = this.code = [...crypto.getRandomValues(new Uint8Array(14))].map((n) => "abcdefghjkmnpqrstuvwxyz23456789"[n % 31]).join("");
    this.host = true;
    this.stake = stake;
    this.say("Making your invite", [el("p", { role: "status" }, "One moment.")], "Cancel");
    showOnly("friend-room");
    let peer;
    try { peer = await this.openPeer(this.PREFIX + code); } catch (error) { if (this.code === code) this.stop("No connection", error.message); return; }
    if (this.code !== code) { peer.destroy(); return; }
    this.peer = peer;
    // The introduction service drops idle lines. Pick it up again while we wait.
    peer.on("disconnected", () => setTimeout(() => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); }, 1500));
    peer.on("connection", (conn) => {
      conn.on("data", (raw) => {
        const message = this.read(raw);
        if (!message || this.peer !== peer) return;
        if (conn === this.conn) { this.hear(message); return; }
        if (message.t === "ask") this.send({ t: "info", from: Profile.data.name, stake: this.stake, full: !!this.conn }, conn);
        if (message.t === "sit") {
          if (this.conn) { this.send({ t: "full" }, conn); return; }
          this.conn = conn;
          this.name = this.cleanName(message.name);
          this.ready();
        }
      });
      conn.on("close", () => { if (conn === this.conn) this.lost(); });
    });
    this.waiting();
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
      el("p", { role: "status" }, "Waiting for your friend. Keep this page open, because the link stops working when you close it."),
      this.privacy(),
    ], "Cancel the invite");
  },
  privacy: () => el("p", { class: "muted" }, "Your browsers connect directly, so you can each see the other's internet address. Only play people you know."),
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
    const here = () => this.code === code;
    let peer;
    try { peer = await this.openPeer(); } catch (error) { if (here()) this.stop("No connection", error.message); return; }
    if (!here()) { peer.destroy(); return; }
    this.peer = peer;
    const late = setTimeout(() => { if (here() && !this.stake) this.stop("Couldn't connect", "Some work, school and phone networks block this. Try another network, or ask your friend for a new link."); }, 20000);
    peer.on("error", (error) => {
      if (here() && !this.stake && error.type === "peer-unavailable") this.stop("That invite has closed", "Your friend may have closed the page. Ask them for a new link.");
    });
    const conn = this.conn = peer.connect(this.PREFIX + code, { reliable: true });
    conn.on("open", () => this.send({ t: "ask" }));
    conn.on("data", (raw) => { const message = this.read(raw); if (message && here() && this.conn === conn) this.hear(message); });
    conn.on("close", () => { if (here() && this.conn === conn) { clearTimeout(late); this.lost(); } });
  },
  invited(message) {
    if (message.full) { this.stop("That match is taken", "Someone else has already joined it. Ask your friend for a new link."); return; }
    if (!this.cleanStake(message.stake)) { this.stop("That invite isn't valid", "Ask your friend for a new link."); return; }
    this.name = this.cleanName(message.from);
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
      el("p", {}, "Same hidden chart, 2 minutes, each at your own pace."), join, this.privacy(),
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
    else if (message.t === "left" && playing) { this.end(); endMatch({ gone: true }); }
    else if (message.t === "again" && !match) { this.yes.them = true; this.rematch(); }
    else if (message.t === "short" && !playing) this.stop("Not enough credits", `${this.name} doesn't have enough demo credits for this stake.`);
  },
  // Only the page that made the invite starts matches.
  begin() {
    if (!this.conn?.open || match) return;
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
  },
  score(mine) {
    if (Date.now() - this.sent < 500) return;
    this.sent = Date.now();
    this.send({ t: "score", v: mine });
  },
  finished(mine) {
    this.send({ t: "final", v: mine });
    this.settle();
    const waited = match;
    setTimeout(() => { if (match && match === waited) this.lost(); }, this.QUIET);
  },
  settle() { if (match?.over && this.final) endMatch(); },
  leave() { if (match?.friend) { this.send({ t: "left" }); this.end(); } },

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
    const { peer } = this;
    Object.assign(this, { code: "", host: false, peer: null, conn: null, stake: 0, agreed: false, yes: { me: false, them: false } });
    setTimeout(() => peer?.destroy(), 400); // lets the last message arrive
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
addEventListener("pagehide", () => Friend.send({ t: "left" }));
