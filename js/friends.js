// Taking an evaluation with friends, by link. relay.js carries the messages.
// Whoever made the invite seats people, picks the market and starts. After that
// every page gets the live prices for itself and tells all the others its score,
// so nobody depends on the page that made the invite.
//
// The fee and the reward are the same as in any other evaluation of that size.
//
// A browser can't be trusted with any of this, so it is for demo credits only.
// Everything a friend's page sends is checked and shown as plain text.
//
// With a server (online.js) none of this is used except the three functions just
// below: remote.js runs the invites, and the server keeps the scores.

// The link and how to send it.
function inviteLink(code, group) {
  const link = new URL(`play.html#friend=${code}`, location.href).href;
  const field = el("input", { type: "text", value: link, readOnly: true, "aria-label": "Invite link", onclick: () => field.select() });
  const copied = el("p", { class: "muted", role: "status" });
  const copy = el("button", { type: "button", class: "button red", onclick: () => navigator.clipboard.writeText(link).then(
    () => { copied.textContent = `Copied. Now send it to your ${group ? "friends" : "friend"}.`; },
    () => { field.select(); copied.textContent = "Copy the link from the box."; }) }, "Copy link");
  const share = navigator.share ? el("button", { type: "button", class: "button secondary", onclick: () => navigator.share({ title: "Take a trading evaluation with me on DualTrading", url: link }).catch(() => {}) }, "Share") : null;
  return [el("div", { class: "invite-link" }, field, copy, share), copied];
}
function rewardText(fee, size) {
  const { payout, reward } = evaluationFor(fee, size);
  return `If you pass, ${money(reward)} goes to your wallet in demo credits. That's ${SHARE * 100}% of the ${money(payout)} payout.`;
}
// What someone sees when they open an invite: [title, parts]. join() says yes.
function inviteOffer({ name, fee, size, market, terms }, join) {
  const group = size > 2, { balance } = Wallet.read(), left = balance - fee;
  const title = `${name} invited you to ${group ? `a ${size}-trader` : "an"} evaluation`;
  if (left < 0) return [title, [el("p", {}, `The fee for this evaluation is ${money(fee)}, and you have ${money(balance)} in demo credits. Add more, then open the link again.`), el("a", { class: "button", href: "wallet.html" }, "Add demo credits")]];
  return [title, [
    el("p", {}, `The fee is ${money(fee)} in demo credits, which leaves you ${money(left)}. ${rewardText(fee, size)}`),
    el("p", {}, `You each get a simulated ${money(terms.account)} account. To pass, make ${money(terms.target)} on the live ${MARKETS[market].label} price in ${lastsFor(fee)} without ever losing more than ${money(terms.loss)}, in at least ${terms.trades} trades. ${group ? "If more than one of you does that, the highest profit passes. Practice bots fill any empty spots." : "If you both do that, the higher profit passes."} `, el("a", { href: "rules.html" }, "All the rules")),
    el("button", { type: "button", class: "button red big", onclick: join }, `Buy for ${money(fee)}`),
  ]];
}

const Friend = {
  // How long without any news from someone in a match before they are out of it.
  // Longer in a long one, so a phone that locks for a minute doesn't end it.
  get QUIET() { return match && match.ends - match.starts > 600000 ? 180000 : 20000; },
  PATIENCE: 75000, // the same, outside a match. A phone pauses a page while you are in another app
  code: "", // the invite we made or opened
  host: "", // the page that made the invite, once we know it. Our own id if it was us
  line: null,
  name: "", // whoever made the invite
  fee: 0,
  size: 2,
  market: "nas",
  // Everyone else, by page: { name, ready }, and in a match { score, met, final, gone }
  people: new Map(),
  round: 0, // the seed of the match being played, which decides what the bots do, so late news from the last one is ignored
  last: null, // our final score, repeated until the next match
  agreed: false, // whether you said yes to the next match, so a fee is never charged without it
  sent: 0,

  // ---------- Connecting ----------

  get mine() { return !!this.line && this.host === this.line.me; },
  get group() { return this.size > 2; },
  get ready() { return [...this.people.values()].filter((p) => p.ready); },
  tellAll(message) { this.line?.send(message, "", { quick: true }); },
  // Opens the line, unless the invite was dropped in the meantime.
  async open() {
    const { code } = this;
    const line = await Line.open(code, (message, from) => { if (this.line === line) this.hear(message, from); });
    if (this.code !== code) { line.close(); return false; }
    this.line = line;
    clearInterval(this.watch);
    this.watch = setInterval(() => this.look(), 2000);
    return true;
  },
  quiet(id, limit) { return Date.now() - (this.line.last[id] ?? Date.now()) > limit; },
  // Lets the others know we're here, and notices when one of them isn't.
  look() {
    const state = $("invite-state");
    if (state) state.textContent = this.line.up ? this.waitingFor() : "This page can't reach the connection service. Check your internet, or turn off any VPN or blocker. It will keep trying.";
    this.tellAll({ t: "here" });
    if (this.last) this.tellAll(this.last);
    if (this.mine && !match) this.tellAll(this.room());
    if (match?.friend) { this.missing(); if (match?.over) this.settle(); return; }
    if (!this.mine && this.host && this.quiet(this.host, this.PATIENCE)) { this.lost(); return; }
    for (const id of this.people.keys()) if (this.quiet(id, this.PATIENCE)) this.drop(id);
  },
  // Takes people who have gone silent out of the match. If nobody can be heard,
  // it's our own connection that dropped, and the evaluation is off.
  missing() {
    const silent = [...this.people].filter(([id, p]) => p.playing && !p.final && (this.quiet(id, this.QUIET) || Date.now() > match.ends + this.QUIET)).map(([, p]) => p);
    if (!silent.length) return;
    const heard = [...this.people.keys()].some((id) => !this.quiet(id, this.QUIET) && !silent.includes(this.people.get(id)));
    if (!heard && !match.me.broke) { this.lost(); return; }
    for (const p of silent) Object.assign(p, { final: true, met: false, gone: true });
    this.settle();
  },
  // What the others are told if this page closes.
  ifClosed() { this.line?.prepare(this.goodbye(), ""); },
  goodbye() { return { t: "left", g: this.round, ...(this.last ? { v: this.last.v, met: this.last.met } : {}) }; },
  cleanName: (name) => (typeof name === "string" && !Profile.problem(name) ? name : "Your friend"),

  // ---------- Making an invite ----------

  async invite(fee, size) {
    this.end();
    this.code = [...crypto.getRandomValues(new Uint8Array(24))].map((n) => "abcdefghjkmnpqrstuvwxyz234567890"[n % 32]).join("");
    Object.assign(this, { fee, size, market: Layout.data.market, name: Profile.data.name });
    this.waiting();
    showOnly("friend-room");
    if (await this.open()) { this.host = this.line.me; this.ifClosed(); }
  },
  // The invite, as sent to people who open the link.
  info() { return { t: "info", name: Profile.data.name, fee: this.fee, size: this.size, market: this.market, full: !!match || this.ready.length >= this.size - 1 }; },
  room() { return { t: "room", names: this.ready.map((p) => p.name) }; },
  waitingFor() {
    if (!this.group) return "Waiting for your friend. Keep this page open, because the link stops working when you close it.";
    const names = this.ready.map((p) => p.name);
    return `${names.length + 1} of ${this.size} are in${names.length ? `: you, ${names.join(", ")}` : ""}. Keep this page open, because the link stops working when you close it.`;
  },
  // "You have 20 minutes", and what they're trading.
  get lasts() { return lastsFor(this.fee); },
  get label() { return MARKETS[this.market].label; },
  reward() { return rewardText(this.fee, this.size); },
  waiting() {
    this.say(this.group ? "Invite friends" : "Invite a friend", [
      el("p", {}, this.group ? `Send this link to up to ${this.size - 1} friends. You all take the same ${money(this.fee)} evaluation for ${this.lasts}, on the live ${this.label} price. ${this.reward()}`
        : `Send this link to one friend. You each take the same ${money(this.fee)} evaluation for ${this.lasts}, on the live ${this.label} price. ${this.reward()}`),
      ...inviteLink(this.code, this.group),
      el("p", { role: "status", id: "invite-state" }, "Getting the link ready."),
      el("div", { id: "invite-go" }),
    ], "Cancel the invite");
  },
  // Someone has joined or left the invite we made.
  seats() {
    if (!this.mine || match || finish) return;
    const { ready } = this, full = ready.length === this.size - 1;
    this.tellAll(this.room());
    if (this.going && full) { this.begin(); return; } // everyone has said yes again
    if (!this.group) {
      if (!full) { this.waiting(); return; }
      this.say(`${ready[0].name} is ready`, [el("p", {}, `Your fee is ${money(this.fee)}. ${this.reward()} The ${this.lasts} start for both of you when you press Start.`), this.startButton()], "Cancel");
    } else {
      if (!$("invite-go")) this.waiting();
      $("invite-state").textContent = this.waitingFor();
      const bots = this.size - 1 - ready.length;
      $("invite-go").replaceChildren(...(ready.length ? [el("p", {}, `Your fee is ${money(this.fee)}. ${bots ? `If you start now, practice bots fill the other ${bots === 1 ? "spot" : `${bots} spots`}. ` : ""}The ${this.lasts} start for everyone when you press Start.`), this.startButton()] : []));
    }
    document.title = ready.length ? `${ready.length + 1} of ${this.size} ready: DualTrading` : "Trade: DualTrading";
  },
  startButton() { return el("button", { type: "button", class: "button red big", onclick: () => this.begin() }, "Start the evaluation"); },
  drop(id) {
    const p = this.people.get(id);
    this.people.delete(id);
    if (finish && p) this.news(`${p.name} has left.`);
    if (finish && !this.group) { this.lost(); return; }
    this.seats();
  },

  // ---------- Opening one ----------

  async visit(code) {
    if (code === this.code) { showOnly("friend-room"); return; }
    this.end();
    this.code = code;
    this.say("Finding your friend", [el("p", { role: "status" }, "Connecting. This can take a few seconds.")], "Cancel");
    showOnly("friend-room");
    // Not a dead end: the inviter's page may be asleep while they're in another app.
    setTimeout(() => {
      if (this.code !== code || this.host) return;
      const up = this.line?.up;
      this.say(up ? "Still looking for your friend" : "Trouble connecting", [el("p", { role: "status" }, up
        ? "You're connected, but your friend's page isn't answering. Ask them to open their invite page and keep it on screen. This page will join by itself. If they closed it, you'll need a new link."
        : "This page can't reach the connection service. Check your internet, or turn off any VPN or blocker. It will keep trying.")], "Cancel");
    }, 12000);
    if (await this.open()) this.ask();
  },
  // Asks until the page that made the invite answers.
  ask() {
    if (!this.line || this.host) return;
    this.tellAll({ t: "ask" });
    setTimeout(() => this.ask(), 1500);
  },
  invited(message) {
    if (message.full) { this.full(); return; }
    if (!FEES.includes(message.fee) || !GROUPS.includes(message.size) || !Object.hasOwn(MARKETS, message.market)) { this.stop("That invite isn't valid", "Ask your friend for a new link."); return; }
    this.name = this.cleanName(message.name);
    this.fee = message.fee;
    this.size = message.size;
    this.market = message.market;
    const { name, fee, size, market } = this;
    const [title, parts] = inviteOffer({ name, fee, size, market, terms: evaluationFor(fee, size) }, () => this.sit());
    this.say(title, parts, "No thanks");
    parts.at(-1).focus();
  },

  async sit() {
    const { code, market } = this;
    this.say("Getting live prices", [el("p", { role: "status" }, "This can take a few seconds.")], "Leave");
    showOnly("friend-room");
    const ready = await Live.ready(market);
    if (this.code !== code) return;
    if (!ready) { this.stop("Live prices aren't coming through", "Check your internet connection, then open the link again. You haven't been charged."); return; }
    this.agreed = true;
    this.line.send({ t: "sit", name: Profile.data.name }, this.host);
    this.say("You're in", [el("p", { role: "status", id: "room-state" }, `Waiting for ${this.name} to start. The ${this.lasts} start for everyone at once.`)], "Leave");
    showOnly("friend-room");
  },
  full() { this.stop("That invite is taken", "It's full, or has already started. Ask your friend for a new link."); },

  // ---------- Messages ----------

  hear(message, from) {
    const fromHost = from === this.host, person = this.people.get(from);
    if (this.mine) {
      if (message.t === "ask") this.line.send(this.info(), from);
      if (message.t === "sit") {
        if (match && person?.playing) { person.ready = true; return; } // finished just before us
        const seated = person?.ready;
        if (match || (!seated && this.ready.length >= this.size - 1)) { this.line.send({ t: "full" }, from); return; }
        this.people.set(from, { name: this.cleanName(message.name), ready: true });
        if (finish) this.news(`${this.people.get(from).name} wants to go again.`);
        else if (!seated) { Sound.play("choose"); this.seats(); }
        return;
      }
    } else {
      if (message.t === "info" && !this.host) { this.host = from; this.ifClosed(); this.invited(message); return; }
      if (message.t === "full" && fromHost && !match) { this.full(); return; }
      if (message.t === "room" && fromHost && this.group && $("room-state") && Array.isArray(message.names)) {
        const names = message.names.slice(0, this.size - 1).map((name) => this.cleanName(name));
        $("room-state").textContent = `${names.length + 1} of ${this.size} are in: ${[this.name, ...names].join(", ")}. Waiting for ${this.name} to start.`;
      }
      if (message.t === "go" && fromHost && this.agreed && !match) { this.seated(message); return; }
    }
    if (message.t === "left" && (!match?.friend || !person?.playing)) {
      if (fromHost && !this.mine) this.lost();
      else if (person) this.drop(from);
      return;
    }
    // The bots' results as the inviter's page has them, so every page agrees.
    if (match?.friend && fromHost && message.t === "final" && message.g === this.round && Array.isArray(message.bots)) {
      const bots = match.rivals.filter((r) => r.bot);
      if (message.bots.length === bots.length && message.bots.every((b) => Array.isArray(b) && Number.isFinite(b[0]) && Math.abs(b[0]) < 1e9)) bots.forEach((r, i) => { r.fixed = { score: cents(message.bots[i][0]), met: message.bots[i][1] === true }; });
    }
    // News from someone in the same match.
    if (!match?.friend || !person?.playing || person.final || message.g !== this.round) return;
    const score = Number.isFinite(message.v) && Math.abs(message.v) < 1e9 ? cents(message.v) : null;
    if (score !== null && ["score", "final", "left"].includes(message.t)) person.score = score;
    if (message.t === "final" && score !== null) { person.final = true; person.met = message.met === true; }
    if (message.t === "left") {
      // They may have finished first. If not, they haven't passed.
      Object.assign(person, { final: true, gone: true, met: score !== null && message.met === true });
      if (!match.over) updatePosition(this.group ? `${person.name} left. Everyone else carries on.` : `${person.name} left. Meet the rules and you pass.`);
    }
    this.settle();
  },

  // ---------- The match ----------

  // Only the page that made the invite starts matches, with whoever said yes.
  begin() {
    if (match || !this.ready.length) return;
    if (Wallet.read().balance < this.fee) { this.poor(); return; }
    if (!Live.markets[this.market].ok(Live.now())) {
      const state = $("invite-state") ?? $("friend-room").querySelector("p");
      state.textContent = "Waiting for live prices. Try again in a few seconds.";
      return;
    }
    const at = Live.now(), seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const seats = [[this.line.me, Profile.data.name], ...[...this.people].filter(([, p]) => p.ready).map(([id, p]) => [id, p.name])];
    for (const [id] of seats.slice(1)) this.line.send({ t: "go", seed, seats, at }, id);
    this.play(seed, seats, at);
  },
  // We've been given a seat. Check it before the fee is charged.
  seated({ seed, seats, at }) {
    const fine = Number.isInteger(seed) && Math.abs(at - Live.now()) < 30000 && Array.isArray(seats) && seats.length >= 2 && seats.length <= this.size
      && seats.every((s) => Array.isArray(s) && typeof s[0] === "string") && new Set(seats.map((s) => s[0])).size === seats.length
      && seats.some((s) => s[0] === this.line.me) && seats.some((s) => s[0] === this.host);
    if (fine) this.play(seed, seats, at);
  },
  poor() { this.stop("Not enough credits", "You don't have enough demo credits for this evaluation. Add more on the Wallet page."); },
  play(seed, seats, at) {
    this.round = seed >>> 0;
    if (Wallet.read().balance < this.fee) { this.poor(); return; }
    document.title = "Trade: DualTrading";
    for (const p of this.people.values()) Object.assign(p, { ready: false, playing: false });
    for (const [id, name] of seats) {
      if (id === this.line.me) continue;
      this.line.last[id] = Date.now(); // the time to go quiet counts from now
      this.people.set(id, { name: this.cleanName(name), ready: false, playing: true, score: 0, met: false, final: false, gone: false });
    }
    Object.assign(this, { last: null, sent: 0, agreed: false, going: false });
    Wallet.change(-this.fee);
    start({ fee: this.fee, size: this.size, marketId: this.market, starts: at, seed: this.round, friends: [...this.people.values()].filter((p) => p.playing) });
    this.ifClosed();
  },
  score(mine) {
    if (Date.now() - this.sent < 700 || this.last) return;
    this.sent = Date.now();
    this.tellAll({ t: "score", g: this.round, v: mine });
  },
  // Your last score, and whether you met every rule. look() keeps repeating it.
  tell(mine, met, bots) {
    this.last = { t: "final", g: this.round, v: mine, met, ...(bots ? { bots } : {}) };
    this.tellAll(this.last);
    this.ifClosed();
  },
  finished(mine, met) {
    this.tell(mine, met, this.mine ? match.rivals.filter((r) => r.bot).map((r) => [r.score, r.met]) : null);
    this.settle();
  },
  // Compares everyone once all the final scores are in.
  settle() {
    if (!match?.over || [...this.people.values()].some((p) => p.playing && !p.final)) return;
    // Give the bots' results a moment to arrive.
    if (!this.mine && !this.people.get(this.host)?.gone && match.rivals.some((r) => r.bot && !r.fixed) && Live.now() < match.ends + 8000) return;
    endMatch();
    for (const [id, p] of this.people) if (p.gone) this.people.delete(id);
    if (!this.mine && !this.people.has(this.host)) this.lost(); // nobody there to start another
    else if (this.mine && !this.people.size && !this.group) this.lost();
    else if (this.ready.length) this.news(`${this.ready.map((p) => p.name).join(", ")} ${this.ready.length > 1 ? "want" : "wants"} to go again.`);
  },
  leave() { if (match?.friend) this.end(); },

  // ---------- Afterwards ----------

  news(text) { const news = $("friend-news"); if (news) news.textContent = text; },
  // Goes back to the invite. It starts by itself once it's full again.
  again() {
    closeFinish();
    if (!this.mine) { this.sit(); return; }
    this.going = true;
    this.waiting();
    showOnly("friend-room");
    this.seats();
  },
  // The page that made the invite is gone, or our own connection dropped.
  lost() {
    const fee = match?.fee ?? this.fee, name = this.mine || !this.name ? [...this.people.values()][0]?.name ?? "Your friend" : this.name, { group } = this;
    this.end();
    if (match?.friend) {
      Wallet.change(fee);
      cleanUp();
      this.stop("The connection dropped", `You lost the connection to ${group ? "the others" : name}, so the evaluation is off. Your ${money(fee)} fee is back in your wallet.`);
    } else if (finish) {
      this.news(`${name} has left.`);
      document.querySelector(".again:not([data-short])")?.replaceChildren("Choose an evaluation");
    } else this.stop("Your friend has left", "Make a new invite, or ask them for a new link.");
  },
  // Closes the connection and forgets the invite.
  end() {
    clearInterval(this.watch);
    this.tellAll(this.goodbye());
    this.line?.close();
    Object.assign(this, { code: "", host: "", line: null, name: "", fee: 0, size: 2, market: "nas", people: new Map(), round: 0, last: null, agreed: false, going: false });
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
  if (Online.on) Remote.invite(fee, groupSize()); else Friend.invite(fee, groupSize());
});
addEventListener("pagehide", () => Friend.line?.sayGoodbye());
