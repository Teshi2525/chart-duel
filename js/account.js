// Your account: a username and password, kept in this browser. The username is
// your profile name. Nobody can play until they've made one or logged in.
//
// The password is never kept, only a salted hash of it. That still isn't real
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
  get exists() { return !!this.data; },
  get open() { return !!this.data?.open; },

  async hash(password, salt, rounds) {
    const bytes = (text) => new TextEncoder().encode(text);
    const key = await crypto.subtle.importKey("raw", bytes(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: bytes(salt), iterations: rounds }, key, 256);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  },
  async create(typed, password) {
    const name = typed.trim().replace(/\s+/g, " ");
    const problem = Profile.problem(name);
    if (problem) throw new Error(problem);
    if (password.length < this.LEAST) throw new Error(`Use at least ${this.LEAST} characters for the password.`);
    const salt = crypto.randomUUID();
    const hash = await this.hash(password, salt, this.ROUNDS);
    if (Profile.left) { Profile.data.name = name; Profile.save(); } // choosing it here isn't one of the 3 changes
    this.data = { salt, hash, rounds: this.ROUNDS, open: true };
    this.save();
  },
  async logIn(typed, password) {
    const { salt, hash, rounds } = this.data;
    const same = typed.trim().replace(/\s+/g, " ").toLowerCase() === Profile.data.name.toLowerCase();
    if (await this.hash(password, salt, rounds) !== hash || !same) throw new Error("That username or password isn't right.");
    this.data.open = true;
    this.save();
  },
  logOut() { this.data.open = false; this.save(); },
  // For a forgotten password. Clears the player, but keeps chart settings.
  forget() {
    for (const key of [this.KEY, Wallet.KEY, Pass.KEY, Profile.KEY]) { try { localStorage.removeItem(key); } catch { /* storage is blocked */ } }
    location.reload();
  },
};
Account.load();

// The form on the Play page.
const SignIn = {
  show(invited = false) {
    const box = document.getElementById("sign-in");
    const fresh = !Account.exists;
    const ownName = !/^Trader \d{4}$/.test(Profile.data.name); // not one we made up
    const name = el("input", { type: "text", id: "account-name", name: "username", value: fresh && ownName ? Profile.data.name : "", maxLength: 16, required: true, autocomplete: "username", spellcheck: false, readOnly: fresh && !Profile.left });
    name.setAttribute("autocapitalize", "none");
    const password = el("input", { type: "password", id: "account-password", name: "password", required: true, autocomplete: fresh ? "new-password" : "current-password" });
    const peek = el("button", { type: "button", class: "link-button", "aria-pressed": "false", onclick: () => {
      const shown = password.type === "text";
      password.type = shown ? "password" : "text";
      peek.textContent = shown ? "Show" : "Hide";
      peek.setAttribute("aria-pressed", String(!shown));
    } }, "Show");
    const error = el("p", { class: "error", role: "alert" });
    const go = el("button", { type: "submit", class: "button red big" }, fresh ? "Create account" : "Log in");
    const form = el("form", { onsubmit: async (event) => {
      event.preventDefault();
      if (go.disabled) return;
      go.disabled = true;
      error.textContent = "";
      try {
        if (fresh) await Account.create(name.value, password.value); else await Account.logIn(name.value, password.value);
        // Offers to keep it with the browser's other passwords, where it can.
        if (window.PasswordCredential) navigator.credentials.store(new PasswordCredential({ id: Profile.data.name, name: Profile.data.name, password: password.value })).catch(() => {});
        box.replaceChildren();
        showRoom();
      } catch (problem) {
        error.textContent = problem.message;
        go.disabled = false;
      }
    } },
    el("label", { htmlFor: "account-name" }, "Username"), name,
    el("div", { class: "password-label" }, el("label", { htmlFor: "account-password" }, "Password"), peek), password,
    el("p", { class: "muted" }, fresh ? `At least ${Account.LEAST} characters. Don't reuse one from another site.` : ""),
    error, go);

    const forgot = el("button", { type: "button", class: "link-button", onclick: () => {
      if (forgot.dataset.sure) { Account.forget(); return; }
      forgot.dataset.sure = "yes";
      forgot.textContent = "Clear this trader and start again";
      forgot.before(el("p", {}, "There's no email to send a reset to, so the only way on is a new account. That clears this browser's name, credits, records, DualPoints and badges."));
    } }, "Forgot your password?");
    box.replaceChildren(
      el("h1", {}, fresh ? "Create your account" : "Log in"),
      el("p", { class: "lead" }, `${invited ? "A friend has invited you to an evaluation. " : ""}${!fresh ? "Welcome back." : Wallet.read().stats.played ? "You need one to trade. Your credits, records and DualPoints stay with you." : "You need one to play."}`),
      form,
      fresh ? el("p", { class: "muted" }, "Your account is saved in this browser only, so it won't be on your other devices.") : forgot);
    if (!matchMedia("(pointer: coarse)").matches) (name.value ? password : name).focus({ preventScroll: true });
  },
};
