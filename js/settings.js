// The Settings page. Everything is saved straight away, and the preview chart
// shows it.
const byId = (id) => document.getElementById(id);

class Preview extends Desk {
  showLegend() {
    super.showLegend();
    byId("no-indicators").hidden = this.indicators.list.length > 0;
  }
}
const previewMarket = new Market(20270101);
const preview = window.LightweightCharts ? new Preview(byId("settings"), previewMarket) : null;
if (preview) {
  preview.reload();
  setInterval(() => {
    if (document.hidden) return;
    preview.tick(previewMarket.tick());
    preview.indicators.tick();
  }, TICK_MS);
} else byId("chart").textContent = "The preview didn't load. Check your internet connection and refresh the page.";

// ---------- Form rows ----------

const row = (label, control) => el("label", { class: "field" }, el("span", {}, label), control);
function pickOne(options, value, change) {
  const select = el("select", { onchange: () => change(options[select.selectedIndex][0]) },
    ...options.map(([id, text]) => el("option", { selected: id === value }, text)));
  return select;
}
const tick = (checked, change) => el("input", { type: "checkbox", checked, onchange: (e) => change(e.target.checked) });
const color = (value, change) => el("input", { type: "color", value, oninput: (e) => change(e.target.value) });
function number(value, min, max, step, change) {
  return el("input", { type: "number", min, max, step, value, onchange: (e) => {
    const typed = Number(e.target.value);
    const next = e.target.value !== "" && Number.isFinite(typed) ? Math.min(max, Math.max(min, typed)) : value;
    e.target.value = value = next;
    change(next);
  } });
}

function restyle() { Layout.save(); preview?.applyStyle(); }

function showControls() {
  const d = Layout.data, t = d.tools;
  const saveTool = (key) => (value) => { t[key] = value; Layout.save(); };

  const plain = color(d.colors.bg || THEMES[d.theme].bg, (v) => { d.colors.bg = v; restyle(); });
  plain.addEventListener("change", showControls);
  byId("background-fields").replaceChildren(
    row("Background", pickOne([...(d.colors.bg ? [["color", "My own color"]] : []), ...backgrounds().map(([id, theme]) => [id, theme.label])],
      d.colors.bg ? "color" : d.theme, (v) => { d.theme = v; d.colors = {}; restyle(); showControls(); })),
    row("Or one plain color", plain),
    ...(THEMES[d.theme].scene && !d.colors.bg ? [
      row("Darken the picture", el("input", { type: "range", min: 0, max: 90, value: Look.data.dim, oninput: (e) => { Look.data.dim = Number(e.target.value); Look.save(); preview?.applyStyle(); } })),
      row("Movement", tick(Look.data.motion, (v) => { Look.data.motion = v; Look.save(); preview?.applyStyle(); })),
    ] : []),
  );
  byId("remove-picture").hidden = !Look.picture();

  byId("chart-fields").replaceChildren(
    row("Timeframe", pickOne(TIMEFRAMES.map(([name]) => [name, name]), d.timeframe, (v) => { d.timeframe = v; Layout.save(); preview?.setTimeframe(v); })),
    row("Type", pickOne(Object.entries(CHART_TYPES), d.type, (v) => { d.type = v; restyle(); })),
    ...[["up", "Rising candles"], ["down", "Falling candles"]].map(([key, label]) =>
      row(label, color(d.colors[key] || THEMES[d.theme][key], (v) => { d.colors[key] = v; restyle(); }))),
    row("Grid lines", tick(d.grid, (v) => { d.grid = v; restyle(); })),
  );

  byId("favorites").replaceChildren(...Object.entries(TOOLS).map(([id, tool]) => {
    const button = el("button", { type: "button", class: "tool-pick", "aria-pressed": String(t.favorites.includes(id)), onclick: () => {
      const on = t.favorites.includes(id);
      t.favorites = on ? t.favorites.filter((f) => f !== id) : [...t.favorites, id];
      button.setAttribute("aria-pressed", String(!on));
      Layout.save();
    } }, icon(id), tool.label);
    return button;
  }));

  const ownColor = color(t.color || "#c8341f", (v) => { t.color = v; Layout.save(); });
  ownColor.disabled = !t.color;
  const fib = el("input", { type: "text", value: t.fib.join(", "), onchange: () => {
    const levels = fib.value.split(/[\s,]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && Math.abs(n) <= 10).slice(0, 16);
    if (levels.length) t.fib = [...new Set(levels)].sort((a, b) => a - b);
    fib.value = t.fib.join(", ");
    Layout.save();
  } });
  byId("tool-fields").replaceChildren(
    row("Line color follows the chart", tick(!t.color, (v) => { t.color = v ? null : ownColor.value; ownColor.disabled = v; Layout.save(); })),
    row("My line color", ownColor),
    row("Line width", pickOne([1, 2, 3, 4].map((w) => [w, `${w}px`]), t.width, saveTool("width"))),
    row("Dashed lines", tick(t.dashed, saveTool("dashed"))),
    row("Magnet: snap to candles", tick(t.magnet, saveTool("magnet"))),
    row("Keep the tool after drawing", tick(t.stay, saveTool("stay"))),
    row("Show drawings on every timeframe", tick(t.allTimeframes, saveTool("allTimeframes"))),
    row("Fib levels", fib),
    row("Long and short: reward for each 1 of risk", number(t.ratio, 0.1, 50, 0.1, saveTool("ratio"))),
    row("Emoji", pickOne(EMOJI.map((face) => [face, face]), t.emoji, saveTool("emoji"))),
  );

  byId("match-fields").replaceChildren(
    row("Usual stake", pickOne(STAKES.map((s) => [s, `$${s}`]), d.stake, (v) => { d.stake = v; Layout.save(); })),
    row("Usual pace", pickOne(Object.entries(PACES), d.pace, (v) => { d.pace = v; Layout.save(); })),
    row("Usual length, live", pickOne(LENGTHS.map((m) => [m, lengthText("live", m)]), d.minutes, (v) => { d.minutes = v; Layout.save(); })),
    row("Usual length, candle by candle", pickOne(CANDLES.map((c) => [c, lengthText("candle", c)]), d.candles, (v) => { d.candles = v; Layout.save(); })),
    row("Contracts for each click", number(d.quantity, 1, MAX_POSITION, 1, (v) => { d.quantity = Math.round(v); Layout.save(); })),
  );

  const volume = el("input", { type: "range", min: 0, max: 100, value: Math.round(Sound.data.volume * 100), oninput: (e) => { Sound.data.volume = e.target.value / 100; Sound.save(); } });
  byId("sound-fields").replaceChildren(
    row("Volume", volume),
    row("Music", tick(Sound.data.music, (v) => { Sound.data.music = v; Sound.save(); if (!v) { Sound.stopMusic(0.5); showListening(); } })),
    row("Music during a match", tick(Sound.data.inMatch, (v) => { Sound.data.inMatch = v; Sound.save(); })),
    row("Sound effects", tick(Sound.data.effects, (v) => { Sound.data.effects = v; Sound.save(); })),
  );
}

// ---------- Presets ----------

let before = null; // the setup to go back to after trying a preset

function useSetup(text, undo) {
  preview?.reload();
  showControls();
  const message = byId("preset-message");
  message.textContent = text;
  if (!undo) return;
  before = undo;
  message.append(" ", el("button", { type: "button", class: "link-button", onclick: () => {
    Presets.use({ data: before });
    useSetup("Your setup is back.");
  } }, "Undo"));
}

function showPresets() {
  byId("presets").replaceChildren(...Presets.all().map((preset) => el("li", {},
    el("button", { type: "button", class: "preset-name", onclick: () => {
      const old = Presets.snapshot();
      Presets.use(preset);
      useSetup(`Using ${preset.name}.`, old);
    } }, preset.name),
    preset.starter ? el("span", { class: "muted" }, "Starter") : el("button", { type: "button", class: "link-button", "aria-label": `Delete ${preset.name}`, onclick: () => {
      Presets.remove(preset.id);
      byId("preset-message").textContent = `Deleted ${preset.name}.`;
      showPresets();
    } }, "Delete"))));
}

byId("preset-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const name = byId("preset-name");
  try {
    const done = Presets.save(name.value);
    byId("preset-message").textContent = done === "replaced" ? `Updated ${name.value.trim()}.` : `Saved ${name.value.trim()}.`;
    name.value = "";
    showPresets();
  } catch (error) { byId("preset-message").textContent = error.message; }
});

// ---------- Other buttons ----------

byId("add-indicator").addEventListener("click", () => preview?.openIndicators());
byId("write-indicator").addEventListener("click", () => preview?.openEditor());

// ---------- Theme ----------

const listen = byId("sound-test");
function showListening() { listen.textContent = Sound.playing ? "Stop the music" : "Hear the music"; }
listen.addEventListener("click", () => {
  if (Sound.playing) Sound.stopMusic(0.5);
  else {
    if (!Sound.data.music) { Sound.data.music = true; Sound.save(); showControls(); }
    Sound.startMusic();
  }
  showListening();
});

function showThemes() {
  byId("themes").replaceChildren(...Object.entries(Look.THEMES).map(([id, theme]) => {
    const picture = el("img", { src: `art/thumb-${id}.webp`, alt: "", width: 640, height: 400 }), name = el("strong", {}, theme.label);
    if (Pass.hasTheme(id)) return el("button", {
      type: "button", class: "theme-pick", "aria-pressed": String(Look.data.theme === id), "data-id": id, onclick: () => useTheme(id),
    }, picture, name, el("span", {}, theme.about));
    const { at } = Pass.TIERS.find((tier) => tier.theme === id);
    return el("a", { class: "theme-pick locked", href: "duelpass.html" }, picture, name, el("span", {}, `Unlocks at ${at.toLocaleString("en-US")} DP. Preview it in the DuelPass.`));
  }));
}
function useTheme(id) {
  const old = { theme: Look.data.theme, chart: Layout.data.theme, colors: Layout.data.colors };
  const set = (theme, chart, colors) => {
    Look.data.theme = theme;
    Look.save();
    Layout.data.theme = chart;
    Layout.data.colors = colors;
    restyle();
    showControls();
    for (const pick of document.querySelectorAll(".theme-pick")) pick.setAttribute("aria-pressed", String(pick.dataset.id === theme));
    Sound.play("choose");
    if (Sound.playing) Sound.follow(theme); else Sound.startMusic(Sound.ctx ? Sound.ctx.currentTime + 0.6 : 0);
    showListening();
  };
  set(id, Look.THEMES[id].chart, {});
  const message = byId("theme-message");
  message.textContent = `Using ${Look.THEMES[id].label}.`;
  if (old.theme !== id) message.append(" ", el("button", { type: "button", class: "link-button", onclick: () => {
    set(old.theme, old.chart, old.colors);
    message.textContent = "Your old theme is back.";
  } }, "Undo"));
}

// ---------- Your own picture ----------

const pictureFile = byId("picture-file");
byId("add-picture").addEventListener("click", () => pictureFile.click());
pictureFile.addEventListener("change", async () => {
  const file = pictureFile.files[0];
  pictureFile.value = "";
  if (!file) return;
  const message = byId("picture-message");
  message.textContent = "Getting it ready...";
  try {
    await Look.usePicture(file);
    Layout.data.theme = "picture";
    Layout.data.colors = {};
    restyle();
    showControls();
    message.textContent = "Your picture is behind the chart. It stays in this browser.";
  } catch (error) { message.textContent = error.message; }
});
byId("remove-picture").addEventListener("click", () => {
  Look.removePicture();
  if (Layout.data.theme === "picture") Layout.data.theme = "space";
  restyle();
  showControls();
  byId("picture-message").textContent = "Your picture is removed.";
});

const resetAll = byId("reset-all");
resetAll.addEventListener("click", () => {
  const old = Presets.snapshot();
  Layout.data = { ...Layout.fresh(), stake: Layout.data.stake, pace: Layout.data.pace, minutes: Layout.data.minutes, candles: Layout.data.candles };
  Layout.save();
  useSetup("Back to the original setup.", old);
  byId("preset-form").scrollIntoView({ block: "center" });
});

showThemes();
showPresets();
showControls();
