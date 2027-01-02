// The entrance and the main menu.
const painting = new KoiPainting(document.getElementById("painting"));
const gate = document.getElementById("gate");
const menu = document.getElementById("menu");
const spill = document.getElementById("spill");
const calm = painting.calm;
const themed = Look.data.theme !== "ink"; // the other themes have a painted scene instead of the koi
let scene = null;
let piggy = null;
let entering = false;

// ---------- Entrance ----------

if (matchMedia("(pointer: coarse)").matches) document.getElementById("enter").textContent = "Tap anywhere to enter";

gate.addEventListener("click", (event) => {
  if (event.target.closest("a")) return; // reading the terms isn't agreeing to them
  // A key press on the button has no position, so spill from the middle.
  const inside = event.clientX || event.clientY;
  enter(inside ? event.clientX : innerWidth / 2, inside ? event.clientY : innerHeight / 2);
});
document.addEventListener("keydown", (event) => {
  if (!gate.hidden && !entering && ["Enter", " "].includes(event.key) && !event.target.closest("a, #sound-toggle")) {
    event.preventDefault();
    enter(innerWidth / 2, innerHeight / 2);
  }
});

function enter(x, y) {
  if (entering) return;
  entering = true;
  Terms.agree();
  Sound.enter();
  history.replaceState(null, "", "#menu");
  document.body.classList.add("leaving");
  if (calm) { goIn(); return; }
  painting.ripple(x, y, 1.6);
  painting.speed = 1.5;
  setTimeout(() => spillInk(spill, x, y, getComputedStyle(document.documentElement).getPropertyValue("--ink").trim(), 1.9, () => {
    if (goIn()) return;
    painting.speed = 1.1;
    spill.style.transition = "opacity 2.2s ease-in";
    requestAnimationFrame(() => { spill.style.opacity = 0; });
    setTimeout(() => { spill.hidden = true; }, 2400);
    setTimeout(() => { painting.speed = 0.13; }, 1700);
  }), 260);
}

// Opens the menu, or a friend's invite if that is what brought you here.
function goIn() {
  let invite = null;
  try {
    invite = sessionStorage.getItem("dualtrading-invite");
    sessionStorage.removeItem("dualtrading-invite");
  } catch { /* storage is blocked */ }
  if (/^#friend=[a-z0-9]+$/.test(invite ?? "")) { location.replace(`play.html${invite}`); return true; }
  showMainMenu();
  return false;
}

// The dark side of the page.
function showMainMenu() {
  gate.hidden = document.getElementById("title").hidden = true;
  menu.hidden = false;
  document.body.classList.add("night");
  if (themed) {
    painting.paused = true;
    painting.canvas.hidden = true;
  } else {
    painting.night = true;
    placeKoi();
  }
  const box = document.getElementById("menu-scene");
  box.hidden = false;
  scene ??= new Scene(box);
  scene.show(themed ? Look.data.theme : "ink");
  for (const part of menu.querySelectorAll("[data-open]")) part.hidden = !OPEN;
  if (OPEN) piggy ??= new Piggy(document.getElementById("piggy"));
  fillRecords();
  void menu.offsetWidth; // lays the menu out first, so its parts can glide in
  menu.classList.add("shown");
  if (entering) document.querySelector(".option.play").focus({ preventScroll: true });
}
function placeKoi() {
  painting.place = innerWidth < 992 ? { x: 0.5, y: 0.34, size: 0.34 } : { x: 0.6, y: 0.47, size: 0.32 };
}
addEventListener("resize", () => { if (!menu.hidden) placeKoi(); });

// Coming back from another page goes straight to the menu. Browsers block
// sound until the first click, so the music waits for one.
if ((location.hash === "#menu" || Look.preview) && Terms.agreed()) {
  painting.ringDrawn = 1;
  painting.began -= 5000;
  showMainMenu();
  document.addEventListener("pointerdown", () => Sound.startMusic(), { once: true });
}

// ---------- Records ----------

function fillRecords() {
  const { stats } = Wallet.read();
  document.getElementById("now-theme").textContent = Look.THEMES[Look.data.theme].label;
  document.getElementById("pass-points").textContent = `${Pass.data.points.toLocaleString("en-US")} DP`;
  document.getElementById("wins").textContent = stats.wins;
  document.getElementById("wins-word").textContent = "passed";
  document.getElementById("streak").textContent = stats.streak > 1 ? `${stats.streak} in a row` : stats.bestStreak > 1 ? `Best run: ${stats.bestStreak}` : "No streak yet";
  document.getElementById("trophy").setAttribute("aria-label",
    `Trophy: ${stats.wins} evaluations passed, current streak ${stats.streak}, best streak ${stats.bestStreak}. Open the leaderboard.`);

  // Your place, with the rivals just around you.
  const all = standings();
  const mine = all.findIndex((row) => row.you);
  const from = Math.max(0, Math.min(mine - 2, all.length - 5));
  document.getElementById("board").replaceChildren(...all.slice(from, from + 5).map((row) => {
    const item = document.createElement("li");
    item.className = row.you ? "you" : "";
    for (const [name, text] of [["place", row.place], ["who", row.name], ["rating", row.rating]]) {
      const part = document.createElement("span");
      part.className = name;
      part.textContent = text;
      if (name === "who" && row.you) {
        part.append(" (you)");
      }
      item.append(part);
    }
    return item;
  }));
}

// ---------- Moving around ----------

for (const option of document.querySelectorAll(".option, .trophy, .board a")) {
  option.addEventListener("pointerenter", () => Sound.play("point"));
  option.addEventListener("click", (event) => {
    if (calm || event.metaKey || event.ctrlKey || event.shiftKey || event.button) return;
    event.preventDefault();
    Sound.play("choose");
    Sound.stopMusic(0.6);
    painting.speed = 1.4;
    menu.classList.add("going");
    setTimeout(() => { location.href = option.href; }, 520);
  });
}
// If the browser's Back button shows this page again, bring the menu back.
addEventListener("pageshow", (event) => {
  if (!event.persisted) return;
  // The theme may have been changed since this page was drawn.
  const drawn = Look.data.theme;
  Online.load();
  Pass.load();
  Profile.load();
  Account.load();
  Look.load();
  if (Look.data.theme !== drawn) { location.reload(); return; }
  menu.classList.remove("going");
  painting.speed = 0.13;
  Wallet.show();
  piggy?.set(Wallet.read().balance);
  fillRecords();
  fillProfile();
  Online.refresh();
});
addEventListener("account", () => {
  piggy?.set(Wallet.read().balance);
  fillRecords();
  fillProfile();
});

// ---------- Sound switch ----------

const soundToggle = document.getElementById("sound-toggle");
function showSound() {
  const on = Sound.data.music || Sound.data.effects;
  soundToggle.textContent = on ? "Sound on" : "Sound off";
  soundToggle.setAttribute("aria-pressed", String(on));
}
soundToggle.addEventListener("click", () => {
  const on = !(Sound.data.music || Sound.data.effects);
  Sound.data.music = Sound.data.effects = on;
  Sound.save();
  if (!on) Sound.stopMusic(0.5);
  else if (!menu.hidden) Sound.startMusic();
  showSound();
});
showSound();
