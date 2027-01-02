// Your profile: the banner in the corner of the menu, and the hub it opens over
// the menu to change your name, your badges and how the leaderboard shows you.
const banner = document.getElementById("profile");

function fillProfile() {
  banner.style.setProperty("--picture", `url("../art/thumb-${Look.data.theme}.webp")`);
  if (!Account.open) {
    banner.replaceChildren(el("span", { class: "profile-name" }, Account.exists ? "Log in" : "Create your account"), el("small", {}, OPEN ? "You need an account to trade" : "It keeps your name and badges"));
    return;
  }
  banner.replaceChildren(
    el("span", { class: "profile-name" }, Profile.data.name),
    el("span", { class: "profile-badges" }, ...wornBadges()),
    el("small", {}, `${Pass.data.points.toLocaleString("en-US")} DP`, Profile.data.hidden ? ", hidden on the leaderboard" : ""));
}

function openHub() {
  const name = el("input", { type: "text", id: "hub-name", value: Profile.data.name, maxLength: 16, autocomplete: "off", spellcheck: false, disabled: !Profile.left });
  const save = el("button", { type: "submit", class: "button", hidden: !Profile.left }, "Change");
  const note = el("p", { class: "muted" }), message = el("p", { class: "message", role: "status" });
  const count = el("span", { class: "muted" }), badges = el("div", { class: "hub-badges" });
  const changed = () => { fillProfile(); fillRecords(); };
  const say = (text) => { message.textContent = text; };
  let sure = ""; // the last change can't be undone, so it is asked twice

  const showName = () => {
    note.textContent = Profile.left === 0 ? "This name is permanent." : Profile.left === 1 ? "1 change left. The next one is permanent." : `${Profile.left} changes left, then it's permanent.`;
    save.textContent = "Change";
    name.disabled = save.hidden = !Profile.left;
  };
  name.addEventListener("input", () => { sure = ""; save.textContent = "Change"; say(""); });
  const form = el("form", { class: "hub-name", onsubmit: async (event) => {
    event.preventDefault();
    const typed = name.value.trim().replace(/\s+/g, " "), problem = Profile.problem(typed);
    if (Profile.left === 1 && !problem && typed !== Profile.data.name && sure !== typed) {
      sure = typed;
      save.textContent = "Keep it for good";
      say(`${typed} will be your name permanently.`);
      return;
    }
    try {
      await Profile.rename(name.value);
      name.value = Profile.data.name;
      say("Name changed.");
      showName();
      changed();
    } catch (error) { say(error.message); }
  } }, name, save);

  const showBadges = () => {
    const worn = Profile.badges;
    count.textContent = `${worn.length} of ${Profile.SLOTS} worn`;
    badges.replaceChildren(...Pass.TIERS.filter((tier) => tier.badge).map(({ badge: id, at }) => {
      const has = Pass.hasBadge(id);
      return el("button", {
        type: "button", "aria-pressed": String(worn.includes(id)), disabled: !has, title: has ? BADGES[id].about : `Unlocks at ${at} DP`, "data-id": id,
        onclick: () => {
          if (!Profile.wear(id)) { say(`You can wear ${Profile.SLOTS}. Take one off first.`); return; }
          say("");
          showBadges();
          changed();
          badges.querySelector(`[data-id="${id}"]`).focus();
        },
      }, badgeArt(id, ""), el("strong", {}, breakable(BADGES[id].name)), has ? null : el("small", {}, `${at} DP`));
    }));
  };
  const hide = el("input", { type: "checkbox", role: "switch", checked: Profile.data.hidden, onchange: () => {
    Profile.hide(hide.checked);
    changed();
  } });

  const hub = el("dialog", { class: "hub", "aria-labelledby": "hub-title", onclose: () => { hub.remove(); banner.focus({ preventScroll: true }); } },
    el("div", { class: "hub-head" }, el("h2", { id: "hub-title" }, "Your profile"), iconButton("close", "Close", () => hub.close())),
    el("label", { class: "hub-label", htmlFor: "hub-name" }, "Name"), form, note, message,
    el("div", { class: "hub-label" }, el("h3", {}, "Badges"), count), badges,
    el("label", { class: "slider" }, el("span", {}, el("strong", {}, "Hide my name"), el("small", {}, "The leaderboard shows Anonymous, without your badges.")), hide),
    el("div", { class: "hub-foot" }, el("a", { class: "button secondary", href: "duelpass.html" }, "Open the DuelPass"),
      el("button", { type: "button", class: "link-button", onclick: () => { Account.logOut(); hub.close(); fillProfile(); } }, "Log out")));
  if (Online.on) hub.append(leaveForGood(() => { hub.close(); fillProfile(); }));
  hub.addEventListener("click", (event) => { if (event.target === hub) hub.close(); }); // the menu behind it
  showName();
  showBadges();
  document.body.append(hub);
  hub.showModal();
  if (!matchMedia("(pointer: coarse)").matches && Profile.left) name.focus();
  else hub.querySelector(".icon-button").focus();
}
// Deleting an account on the server. It can't be undone, so it asks for the password.
function leaveForGood(done) {
  const password = el("input", { type: "password", id: "delete-password", autocomplete: "current-password", required: true });
  const error = el("p", { class: "message", role: "alert" });
  return el("details", { class: "hub-delete" }, el("summary", {}, "Delete my account"),
    el("p", { class: "muted" }, "This removes your name, password, records, DualPoints and badges for good. Evaluations you took stay in other traders' histories without your name."),
    el("form", { class: "hub-name", onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = "";
      try {
        await Online.ask("account/delete", { password: password.value });
        Object.assign(Online, { name: "" });
        Online.forget();
        done();
      } catch (problem) { error.textContent = problem.message; }
    } }, el("label", { class: "visually-hidden", htmlFor: "delete-password" }, "Your password"), Object.assign(password, { placeholder: "Your password" }), el("button", { type: "submit", class: "button secondary" }, "Delete for good")), error);
}
banner.addEventListener("click", () => {
  Sound.play("choose");
  if (Account.open) openHub(); else location.href = OPEN ? "play.html" : "play.html#log-in";
});
fillProfile();
