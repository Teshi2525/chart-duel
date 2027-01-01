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

  byId("chart-fields").replaceChildren(
    row("Timeframe", pickOne(TIMEFRAMES.map(([name]) => [name, name]), d.timeframe, (v) => { d.timeframe = v; Layout.save(); preview?.setTimeframe(v); })),
    row("Type", pickOne(Object.entries(CHART_TYPES), d.type, (v) => { d.type = v; restyle(); })),
    row("Theme", pickOne(Object.entries(THEMES).map(([id, theme]) => [id, theme.label]), d.theme, (v) => { d.theme = v; d.colors = {}; restyle(); showControls(); })),
    ...[["bg", "Background"], ["up", "Rising candles"], ["down", "Falling candles"]].map(([key, label]) =>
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
    row("Usual length", pickOne(LENGTHS.map((m) => [m, `${m} min`]), d.minutes, (v) => { d.minutes = v; Layout.save(); })),
    row("Contracts for each click", number(d.quantity, 1, MAX_POSITION, 1, (v) => { d.quantity = Math.round(v); Layout.save(); })),
  );

  const volume = el("input", { type: "range", min: 0, max: 100, value: Math.round(Sound.data.volume * 100), oninput: (e) => { Sound.data.volume = e.target.value / 100; Sound.save(); } });
  byId("sound-fields").replaceChildren(
    row("Volume", volume),
    row("Music", tick(Sound.data.music, (v) => { Sound.data.music = v; Sound.save(); if (!v) Sound.stopMusic(0.5); })),
    row("Drums, coins and brushes", tick(Sound.data.effects, (v) => { Sound.data.effects = v; Sound.save(); })),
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

const listen = byId("sound-test");
listen.addEventListener("click", () => {
  if (Sound.playing) { Sound.stopMusic(0.5); listen.textContent = "Hear it"; return; }
  if (Sound.data.music) { Sound.enter(); listen.textContent = "Stop"; } else Sound.drum(0.9);
});

const resetAll = byId("reset-all");
resetAll.addEventListener("click", () => {
  const old = Presets.snapshot();
  Layout.data = { ...Layout.fresh(), stake: Layout.data.stake, minutes: Layout.data.minutes };
  Layout.save();
  useSetup("Back to the original setup.", old);
  byId("preset-form").scrollIntoView({ block: "center" });
});

showPresets();
showControls();
