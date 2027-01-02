// Your account: a username and password. The username is your profile name.
// Nobody can play until they've made one or logged in.
//
// With a server (online.js) the account is there, and works on any device. The
// password goes to it over a secure connection and is never kept here.
//
// Without one, everything is in this browser. The password is never kept, only a salted hash of it. That still isn't real
// security: everything is in the browser, so its owner can change any of it.
// Before real money, accounts must live on a server.
const Account = {
  KEY: "dualtrading-account",
  ROUNDS: 310000,
  LEAST: 8, // characters in a password
  data: null, // { salt, hash, rounds, open }

  load() {
    this.data = null;
    try {
      const saved = JSON.parse(localStorage.getItem(this.KEY));
      if (typeof saved?.salt === "string" && typeof saved.hash === "string" && Number.isInteger(saved.rounds)) this.data = saved;
    } catch { /* none yet */ }
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* storage is blocked: it lasts until the page closes */ }
  },
  get exists() { return Online.on ? !!Online.name : !!this.data; },
  get open() { return Online.on ? !!Online.account : !!this.data?.open; },

  async hash(password, salt, rounds) {
    const bytes = (text) => new TextEncoder().encode(text);
    const key = await crypto.subtle.importKey("raw", bytes(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: rounds }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  },
  // With a server this gives back a recovery code to keep.
  async create(typed, password) {
    const name = typed.trim().replace(/\s+/g, " ");
    const problem = Profile.problem(name);
    if (problem) throw new Error(problem);
    if (password.length < this.LEAST) throw new Error(`Use at least ${this.LEAST} characters for the password.`);
    if (Online.on) {
      const made = await Online.ask("account", { name, password });
      Online.enter(made);
      return made.recovery;
    }
    const salt = crypto.randomUUID();
    const hash = await this.hash(password, salt, this.ROUNDS);
    if (Profile.left) { Profile.data.name = name; Profile.save(); } // choosing it here isn't one of the 3 changes
    this.data = { salt, hash, rounds: this.ROUNDS, open: true };
    this.save();
  },
  async logIn(typed, password) {
    if (Online.on) { Online.enter(await Online.ask("login", { name: typed, password })); return; }
    const { salt, hash, rounds } = this.data;
    const same = typed.trim().replace(/\s+/g, " ").toLowerCase() === Profile.data.name.toLowerCase();
    if (await this.hash(password, salt, rounds) !== hash || !same) throw new Error("That username or password isn't right.");
    this.data.open = true;
    this.save();
  },
  async recover(name, recovery, next) {
    const made = await Online.ask("recover", { name, recovery, next });
    Online.enter(made);
    return made.recovery;
  },
  logOut() {
    if (Online.on) { Online.ask("logout", {}).catch(() => {}); Online.forget(); return; }
    this.data.open = false;
    this.save();
  },
  // For a forgotten password. Clears the player, but keeps chart settings.
  forget() {
    for (const key of [this.KEY, Wallet.KEY, Pass.KEY, Profile.KEY]) { try { localStorage.removeItem(key); } catch { /* storage is blocked */ } }
    location.reload();
  },
};
Account.load();

// The form on the Play page. mode is "create", "login" or, with a server, "recover".
const SignIn = {
  show(invited = false, mode = Account.exists ? "login" : "create") {
    const box = document.getElementById("sign-in"), fresh = mode === "create", recover = mode === "recover";
    const ownName = !/^Trader( \d{4})?$/.test(Profile.data.name); // not one we made up
    const fixed = fresh && !Online.on && !Profile.left;
    const name = el("input", { type: "text", id: "account-name", name: "username", value: fresh ? (ownName ? Profile.data.name : "") : Online.name, maxLength: 16, required: true, autocomplete: "username", spellcheck: false, readOnly: fixed });
    name.setAttribute("autocapitalize", "none");
    const code = el("input", { type: "text", id: "account-code", name: "recovery", required: true, autocomplete: "off", spellcheck: false });
    code.setAttribute("autocapitalize", "none");
    const password = el("input", { type: "password", id: "account-password", name: "password", required: true, autocomplete: mode === "login" ? "current-password" : "new-password" });
    const peek = el("button", { type: "button", class: "link-button", "aria-pressed": "false", onclick: () => {
      const shown = password.type === "text";
      password.type = shown ? "password" : "text";
      peek.textContent = shown ? "Show" : "Hide";
      peek.setAttribute("aria-pressed", String(!shown));
    } }, "Show");
    const error = el("p", { class: "error", role: "alert" });
    const go = el("button", { type: "submit", class: "button red big" }, { create: "Create account", login: "Log in", recover: "Set the new password" }[mode]);
    const form = el("form", { onsubmit: async (event) => {
      event.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      error.textContent = "";
      try {
        const recovery = await (fresh ? Account.create(name.value, password.value) : recover ? Account.recover(name.value, code.value, password.value) : Account.logIn(name.value, password.value));
        // Offers to keep it with the browser's other passwords, where it can.
        if (window.PasswordCredential) navigator.credentials.store(new PasswordCredential({ id: Profile.data.name, name: Profile.data.name, password: password.value })).catch(() => {});
        if (recovery) { this.keepCode(recovery); return; }
        box.replaceChildren();
        showRoom();
      } catch (problem) {
        error.textContent = problem.message;
        go.disabled = false;
      }
    } },
    el("label", { htmlFor: "account-name" }, "Username"), name,
    ...(recover ? [el("label", { htmlFor: "account-code" }, "Recovery code"), code] : []),
    el("div", { class: "password-label" }, el("label", { htmlFor: "account-password" }, recover ? "New password" : "Password"), peek), password,
    el("p", { class: "muted" }, mode === "login" ? "" : `At least ${Account.LEAST} characters. Don't reuse one from another site.`),
    error, go);
    const other = (text, next) => el("button", { type: "button", class: "link-button", onclick: () => this.show(invited, next) }, text);

    const forgot = el("button", { type: "button", class: "link-button", onclick: () => {
      if (forgot.dataset.sure) { Account.forget(); return; }
      forgot.dataset.sure = "yes";
      forgot.textContent = "Clear this trader and start again";
      forgot.before(el("p", {}, "There's no email to send a reset to, so the only way on is a new account. That clears this browser's name, records, DualPoints and badges."));
    } }, "Forgot your password?");
    const foot = Online.on ? {
      create: [el("p", {}, "Already have one? ", other("Log in", "login")), el("p", { class: "muted" }, "Your account works on any device. Other traders can see your username.")],
      login: [el("p", {}, other("Forgot your password?", "recover")), el("p", {}, "New here? ", other("Create an account", "create"))],
      recover: [el("p", {}, "You were given this code when you made your account. Without it we can't check that the account is yours."), el("p", {}, other("Back to log in", "login"))],
    }[mode] : [fresh ? el("p", { class: "muted" }, "Your account is saved in this browser only, so it won't be on your other devices.") : forgot];
    const why = mode === "login" ? "Welcome back." : recover ? "Use your recovery code to choose a new password." : !Online.on && Wallet.read().stats.played ? "You need one to trade. Your records and DualPoints stay with you." : OPEN ? "You need one to play." : "It keeps your name and badges, and you'll need one when evaluations open.";
    box.replaceChildren(
      el("h1", {}, { create: "Create your account", login: "Log in", recover: "Reset your password" }[mode]),
      el("p", { class: "lead" }, `${invited && !recover ? "A friend has invited you to an evaluation. " : ""}${why}`), form, ...foot);
    if (!matchMedia("(pointer: coarse)").matches) (name.value ? (recover ? code : password) : name).focus({ preventScroll: true });
  },
  // The only way back in after forgetting a password, and it's only shown once.
  keepCode(recovery) {
    const note = el("p", { class: "muted", role: "status" });
    const text = el("input", { type: "text", readOnly: true, value: recovery, "aria-label": "Recovery code", onclick: () => text.select() });
    const box = document.getElementById("sign-in");
    box.replaceChildren(
      el("h1", {}, "Keep your recovery code"),
      el("p", { class: "lead" }, "If you forget your password, this code is the only way back into your account. Write it down or save it somewhere safe. We can't show it again."),
      el("div", { class: "panel friend-panel" }, el("div", { class: "invite-link" }, text, el("button", { type: "button", class: "button", onclick: () => navigator.clipboard.writeText(recovery).then(
        () => { note.textContent = "Copied."; }, () => { text.select(); note.textContent = "Copy the code from the box."; }) }, "Copy code")), note),
      el("p", {}, el("button", { type: "button", class: "button red big", onclick: () => { box.replaceChildren(); showRoom(); } }, "I've saved it")));
  },
};
