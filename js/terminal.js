// The trading screen's toolbars, menus and indicator window.

// Our own icons, drawn on a 24 by 24 grid.
const ICONS = {
  cursor: "M12 3v6M12 15v6M3 12h6M15 12h6",
  trend: "M6.5 17.5l11-11M5 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M16 6.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  ray: "M6.5 17.5L21 3M5 17.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M12 11a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  extended: "M3 21L21 3M7 15.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M14 8.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0",
  horizontal: "M3 12h7M14 12h7M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  horizontalRay: "M7 12h14M3 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  vertical: "M12 3v7M12 14v7M10 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  channel: "M4 14L16 4M8 20L20 10",
  fib: "M3 5h18M3 10h18M3 15h18M3 20h18",
  pattern: "M4 19L8 6l5 8 5-9 2 14-7-5z",
  path: "M3 18l6-8 5 5 7-9M16 5.500h5v5",
  long: "M3 6h18M3 13h18M3 19h18M12 11V8M10 9.500L12 7.500l2 2",
  short: "M3 5h18M3 11h18M3 18h18M12 13v3M10 14.500l2 2 2-2",
  priceRange: "M5 4h14M5 20h14M12 7v10M9.500 9.500L12 7l2.500 2.500",
  barRange: "M4 5v14M20 5v14M7 12h10M14.500 9.500L17 12l-2.500 2.500",
  profile: "M5 3v18M5 6h6M5 10h12M5 14h9M5 18h4",
  brush: "M4 20c4 0 5-1 5-4l9-11 2 2-10 10M9 16l2 2",
  rectangle: "M5 6h14v12H5z",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  emoji: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M9 10v.5M15 10v.5M8.500 14c2 2.500 5 2.500 7 0",
  measure: "M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2.500 2.500M13 6l2 2",
  zoom: "M4 10.500a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0M15.500 15.500L21 21M10.500 7.500v6M7.500 10.500h6",
  magnet: "M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4",
  stay: "M4 20l1-4L15 6l3 3L8 19zM16 15h5v5h-5zM17 15v-1.500a1.500 1.500 0 0 1 3 0V15",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  hide: "M3 12c4-7 14-7 18 0c-4 7-14 7-18 0M9.500 12a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0",
  link: "M10 14l4-4M8 11l-2.500 2.500a3.500 3.500 0 0 0 5 5L13 16M11 8l2.500-2.500a3.500 3.500 0 0 1 5 5L16 13",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
  redo: "M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3",
  candles: "M8 3v3M8 16v4M5.500 6h5v10h-5zM16 5v3M16 15v5M13.500 8h5v7h-5z",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  indicators: "M3 17l5-6 4 3 8-9M4 21h16",
  reset: "M4 12a8 8 0 1 0 3-6.200M7 2v4h4",
  grip: "M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1",
  close: "M6 6l12 12M18 6L6 18",
  down: "M7 10l5 5 5-5",
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

// Builds an element: el("button", { class: "x", onclick }, "text", child)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== "list") node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}
const iconButton = (name, label, onclick, extra = {}) =>
  el("button", { type: "button", class: "icon-button", title: label, "aria-label": label, onclick, ...extra }, icon(name));

// ---------- Pop-up menus ----------

let openMenu = null;
function closeMenu() {
  openMenu?.node.remove();
  openMenu = null;
}
function showMenu(anchor, ...content) {
  const again = openMenu?.anchor === anchor;
  closeMenu();
  if (again) return;
  const node = el("div", { class: "menu", "data-ui": "" }, ...content);
  document.body.append(node);
  const a = anchor.getBoundingClientRect(), m = node.getBoundingClientRect();
  const beside = anchor.closest(".tool-rail");
  const left = beside ? a.right + 4 : a.left;
  const top = beside ? a.top : a.bottom + 4;
  node.style.left = `${Math.max(4, Math.min(left, innerWidth - m.width - 4))}px`;
  node.style.top = `${Math.max(4, Math.min(top, innerHeight - m.height - 4))}px`;
  openMenu = { node, anchor };
  node.querySelector("button, input, select")?.focus();
}
document.addEventListener("pointerdown", (e) => {
  if (openMenu && !openMenu.node.contains(e.target) && !openMenu.anchor.contains(e.target)) closeMenu();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && openMenu) { openMenu.anchor.focus(); closeMenu(); e.stopImmediatePropagation(); }
});

// ---------- The trading screen ----------

const TOOL_GROUPS = [
  ["trend", "ray", "extended", "horizontal", "horizontalRay", "vertical", "channel"],
  ["fib"],
  ["pattern", "path"],
  ["long", "short", "priceRange", "barRange", "profile"],
  ["brush", "rectangle"],
  ["text"],
  ["emoji"],
];
const FAVORITES = ["horizontalRay", "fib", "trend", "vertical", "priceRange", "rectangle", "horizontal", "brush", "long", "short", "text", "profile", "path"];
const EMOJI = ["🚀", "🔥", "💰", "🎯", "⚠️", "❌", "✅", "⬆️", "⬇️", "😂", "😱", "🐂", "🐻", "👀", "⭐", "💎"];

class Terminal {
  constructor(root, market) {
    this.root = root;
    this.stopper = new AbortController();
    this.chartBox = root.querySelector("#chart");
    this.view = new ChartView(this.chartBox, market);
    this.drawings = new Drawings(this.view, this.chartBox, () => this.refresh());
    this.indicators = new Indicators(this.view, () => this.indicatorsChanged());
    this.restoring = true;
    this.buildTopBar();
    this.buildRail();
    this.buildFavorites();
    this.applyStyle(false);
    this.refresh();
    this.restore();
    addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select, dialog, .menu")) return;
      if (this.drawings.key(e)) e.preventDefault();
    }, { signal: this.stopper.signal });
  }

  async restore() {
    for (const saved of Layout.data.indicators.slice(0, 20)) {
      if (this.stopper.signal.aborted) return;
      if (saved && typeof saved.source === "string") await this.indicators.add(saved.source, saved);
    }
    this.restoring = false;
    this.indicatorsChanged();
  }

  tick(second) {
    this.view.addTick(second);
    this.drawings.dirty = true;
  }

  destroy() {
    this.stopper.abort();
    closeMenu();
    for (const dialog of document.querySelectorAll("dialog.window")) dialog.remove();
    this.indicators.destroy();
    this.drawings.destroy();
    this.view.destroy();
    for (const part of [".top-bar", ".tool-rail", "#legend"]) this.root.querySelector(part).replaceChildren();
    this.root.querySelector(".favorites")?.remove();
    this.root.querySelector(".selection-bar")?.remove();
  }

  // ---------- Top bar ----------

  buildTopBar() {
    const frames = TIMEFRAMES.map(([name]) => el("button", {
      type: "button", class: "frame", "data-frame": name, onclick: () => this.setTimeframe(name),
    }, name));
    this.undoButton = iconButton("undo", "Undo", () => this.drawings.undo());
    this.redoButton = iconButton("redo", "Redo", () => this.drawings.redo());
    this.root.querySelector(".top-bar").append(
      el("span", { class: "symbol" }, "NQ"),
      iconButton("candles", "Chart type", (e) => this.typeMenu(e.currentTarget)),
      el("span", { class: "divider" }),
      el("div", { class: "frames", role: "group", "aria-label": "Timeframe" }, ...frames),
      el("span", { class: "divider" }),
      el("button", { type: "button", class: "text-button", onclick: () => this.openIndicators() }, icon("indicators"), "Indicators"),
      iconButton("settings", "Chart colors", (e) => this.styleMenu(e.currentTarget)),
      iconButton("reset", "Reset view", () => this.view.resetView()),
      el("span", { class: "divider" }), this.undoButton, this.redoButton,
    );
  }

  setTimeframe(name) {
    Layout.data.timeframe = name;
    Layout.save();
    this.view.setTimeframe(name);
    this.indicators.tick(true);
    this.view.resetView();
    this.refresh();
  }

  applyStyle(save = true) {
    this.view.restyle();
    this.chartBox.style.setProperty("--chart-text", this.view.theme.text);
    this.chartBox.style.setProperty("--chart-bg", this.view.theme.bg);
    this.drawings.dirty = true;
    if (save) Layout.save();
  }

  typeMenu(anchor) {
    showMenu(anchor, ...Object.entries(CHART_TYPES).map(([id, label]) => el("button", {
      type: "button", class: "menu-item", "aria-pressed": String(Layout.data.type === id),
      onclick: () => { Layout.data.type = id; this.applyStyle(); closeMenu(); },
    }, label)));
  }

  styleMenu(anchor) {
    const themes = el("div", { class: "menu-row" }, ...Object.entries(THEMES).map(([id, theme]) => el("button", {
      type: "button", class: "text-button",
      onclick: () => { Layout.data.theme = id; Layout.data.colors = {}; this.applyStyle(); closeMenu(); this.styleMenu(anchor); },
    }, theme.label)));
    const now = this.view.theme;
    const pickers = [["bg", "Background"], ["up", "Rising candles"], ["down", "Falling candles"]].map(([key, label]) =>
      el("label", { class: "field" }, label, el("input", {
        type: "color", value: now[key],
        oninput: (e) => { Layout.data.colors[key] = e.target.value; this.applyStyle(); },
      })));
    const grid = el("label", { class: "field" }, "Grid lines", el("input", {
      type: "checkbox", checked: Layout.data.grid,
      onchange: (e) => { Layout.data.grid = e.target.checked; this.applyStyle(); },
    }));
    showMenu(anchor, themes, ...pickers, grid);
  }

  // ---------- Left toolbar and favorites ----------

  buildRail() {
    const d = this.drawings;
    const rail = this.root.querySelector(".tool-rail");
    this.toolButtons = [];
    const toolButton = (tool) => {
      const button = iconButton(tool, TOOLS[tool].label, (e) => {
        const chosen = e.currentTarget.dataset.tool;
        if (chosen === "emoji" && d.tool !== "emoji") return this.emojiMenu(e.currentTarget);
        d.pick(d.tool === chosen ? null : chosen);
      }, { "data-tool": tool });
      this.toolButtons.push(button);
      return button;
    };
    this.cursorButton = iconButton("cursor", "Cursor", () => d.pick(null));
    rail.append(this.cursorButton);
    for (const group of TOOL_GROUPS) {
      const button = toolButton(group[0]);
      if (group.length === 1) { rail.append(button); continue; }
      const more = el("button", {
        type: "button", class: "more", title: "More tools", "aria-label": `More tools like ${TOOLS[group[0]].label}`,
        onclick: () => showMenu(more, ...group.map((tool) => el("button", {
          type: "button", class: "menu-item",
          onclick: () => {
            button.dataset.tool = tool;
            button.title = TOOLS[tool].label;
            button.setAttribute("aria-label", TOOLS[tool].label);
            button.replaceChildren(icon(tool));
            closeMenu();
            d.pick(tool);
          },
        }, icon(tool), TOOLS[tool].label))),
      });
      rail.append(el("div", { class: "tool-group" }, button, more));
    }
    const toggle = (name, label, read, flip) => {
      const button = iconButton(name, label, () => { flip(); d.changed(); });
      button.read = read;
      this.toggles.push(button);
      return button;
    };
    this.toggles = [];
    rail.append(
      el("hr"), toolButton("measure"), toolButton("zoom"), el("hr"),
      toggle("magnet", "Magnet: snap to candles", () => d.magnet, () => { d.magnet = !d.magnet; }),
      toggle("stay", "Keep drawing with the same tool", () => d.stay, () => { d.stay = !d.stay; }),
      toggle("lock", "Lock all drawings", () => d.locked, () => { d.locked = !d.locked; }),
      toggle("hide", "Hide all drawings", () => d.hidden, () => { d.hidden = !d.hidden; d.selected = null; }),
      toggle("link", "Show drawings on every timeframe", () => d.allTimeframes, () => { d.allTimeframes = !d.allTimeframes; }),
      el("hr"), iconButton("trash", "Delete all drawings", () => d.clear()),
    );
  }

  emojiMenu(anchor) {
    showMenu(anchor, el("div", { class: "emoji-grid" }, ...EMOJI.map((face) => el("button", {
      type: "button", onclick: () => { this.drawings.emoji = face; closeMenu(); this.drawings.pick("emoji"); },
    }, face))));
  }

  buildFavorites() {
    const grip = el("span", { class: "grip", title: "Drag to move" }, icon("grip"));
    const bar = el("div", { class: "favorites", "data-ui": "", role: "toolbar", "aria-label": "Favorite tools" }, grip,
      ...FAVORITES.map((tool) => {
        const button = iconButton(tool, TOOLS[tool].label, () => this.drawings.pick(this.drawings.tool === tool ? null : tool), { "data-tool": tool });
        this.toolButtons.push(button);
        return button;
      }));
    const area = this.root.querySelector(".chart-area");
    area.append(bar);
    grip.addEventListener("pointerdown", (start) => {
      start.preventDefault();
      grip.setPointerCapture(start.pointerId);
      const box = bar.getBoundingClientRect(), outer = area.getBoundingClientRect();
      const dx = start.clientX - box.left, dy = start.clientY - box.top;
      const move = (e) => {
        bar.style.right = "auto";
        bar.style.left = `${Math.max(0, Math.min(outer.width - box.width, e.clientX - outer.left - dx))}px`;
        bar.style.top = `${Math.max(0, Math.min(outer.height - box.height, e.clientY - outer.top - dy))}px`;
      };
      grip.addEventListener("pointermove", move);
      grip.addEventListener("lostpointercapture", () => grip.removeEventListener("pointermove", move), { once: true });
    });
  }

  // Brings every button in line with what is switched on.
  refresh() {
    const d = this.drawings;
    if (!this.toggles) return;
    for (const button of this.root.querySelectorAll("[data-frame]")) {
      button.setAttribute("aria-pressed", String(button.dataset.frame === Layout.data.timeframe));
    }
    for (const button of this.toolButtons) button.setAttribute("aria-pressed", String(button.dataset.tool === d.tool));
    for (const button of this.toggles) button.setAttribute("aria-pressed", String(button.read()));
    this.cursorButton.setAttribute("aria-pressed", String(!d.tool));
    this.undoButton.disabled = !d.undoList.length;
    this.redoButton.disabled = !d.redoList.length;
    this.chartBox.classList.toggle("drawing", !!d.tool);
    this.showSelection();
  }

  showSelection() {
    const item = this.drawings.locked ? null : this.drawings.selected;
    if (item === this.shownSelection) return;
    this.shownSelection = item;
    this.root.querySelector(".selection-bar")?.remove();
    if (!item) return;
    const apply = (change) => { Object.assign(item, change); this.drawings.commit(); };
    this.root.querySelector(".chart-area").append(el("div", { class: "selection-bar", "data-ui": "", role: "toolbar", "aria-label": "Selected drawing" },
      el("input", { type: "color", value: item.color, title: "Color", "aria-label": "Color",
        oninput: (e) => { item.color = e.target.value; this.drawings.dirty = true; }, onchange: () => this.drawings.commit() }),
      el("select", { title: "Line width", "aria-label": "Line width", onchange: (e) => apply({ width: Number(e.target.value) }) },
        ...[1, 2, 3, 4].map((w) => el("option", { value: w, selected: w === item.width }, `${w}px`))),
      el("button", { type: "button", class: "text-button", "aria-pressed": String(item.dashed),
        onclick: (e) => { apply({ dashed: !item.dashed }); e.target.setAttribute("aria-pressed", String(item.dashed)); } }, "Dashed"),
      iconButton("trash", "Delete drawing", () => this.drawings.removeSelected()),
    ));
  }

  // ---------- Indicators ----------

  indicatorsChanged() {
    if (this.stopper.signal.aborted) return;
    this.drawings.dirty = true;
    if (!this.restoring) {
      Layout.data.indicators = this.indicators.save();
      Layout.save();
    }
    this.showLegend();
  }

  showLegend() {
    const { list } = this.indicators;
    const legend = this.root.querySelector("#legend");
    if (!list.length) { legend.replaceChildren(); return; }
    const toggle = el("button", {
      type: "button", class: "legend-toggle", "aria-expanded": String(!this.folded),
      "aria-label": `${list.length} indicators on the chart`,
      onclick: () => { this.folded = !this.folded; this.showLegend(); },
    }, icon("down"), String(list.length));
    const rows = this.folded ? [] : list.map((item) => {
      const numbers = Object.values(item.inputs || {}).filter((v) => typeof v === "number").join(" ");
      return el("div", { class: `legend-row${item.hidden ? " off" : ""}` },
        el("span", { class: "swatch", style: `background:${Object.values(item.colors || {})[0] || "#f5334f"}` }),
        el("span", { class: "legend-name" }, item.definition.name, numbers ? ` ${numbers}` : ""),
        item.error ? el("span", { class: "legend-error", title: item.error }, `Stopped: ${item.error}`) : null,
        iconButton("hide", item.hidden ? "Show" : "Hide", () => this.indicators.setHidden(item, !item.hidden)),
        item.inputs ? iconButton("settings", "Settings", () => this.openSettings(item)) : null,
        iconButton("close", "Remove", () => this.indicators.remove(item)));
    });
    legend.replaceChildren(toggle, ...rows);
  }

  openWindow(title, ...content) {
    document.querySelector("dialog.window")?.remove();
    const dialog = el("dialog", { class: "window", "aria-label": title, onclose: () => dialog.remove() },
      el("div", { class: "window-head" }, el("h2", {}, title), iconButton("close", "Close", () => dialog.close())), ...content);
    document.body.append(dialog);
    dialog.showModal();
    return dialog;
  }

  openSettings(item) {
    const inputs = { ...item.inputs }, colors = { ...item.colors };
    const apply = () => this.indicators.change(item, { ...inputs }, { ...colors });
    const words = (key) => key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
    const fields = Object.entries(inputs).map(([key, value]) => {
      const kind = typeof value;
      return el("label", { class: "field" }, words(key), el("input", {
        type: kind === "boolean" ? "checkbox" : kind === "number" ? "number" : "text",
        ...(kind === "boolean" ? { checked: value } : { value }),
        ...(kind === "number" ? { step: Number.isInteger(value) ? "1" : "any" } : {}),
        onchange: (e) => {
          if (kind === "number") {
            let next = Number(e.target.value);
            // Built-in settings are lengths and multipliers, so keep them sensible.
            if (!item.sandbox) next = Number.isInteger(item.definition.inputs[key]) && !/multiplier|deviations/.test(key)
              ? Math.min(500, Math.max(1, Math.round(next))) : Math.min(50, Math.max(0.001, next));
            if (!Number.isFinite(next)) next = value;
            e.target.value = inputs[key] = next;
          } else inputs[key] = kind === "boolean" ? e.target.checked : e.target.value;
          apply();
        },
      }));
    });
    const pickers = Object.keys(colors).map((key) => el("label", { class: "field" }, `${words(key)} color`, el("input", {
      type: "color", value: colors[key].slice(0, 7), oninput: (e) => { colors[key] = e.target.value; apply(); },
    })));
    this.openWindow(item.definition.name, el("div", { class: "fields" }, ...fields, ...pickers));
  }

  openIndicators() {
    const results = el("div", { class: "results" });
    const search = el("input", { type: "search", placeholder: "Search indicators", "aria-label": "Search indicators", oninput: () => show() });
    const message = el("p", { class: "window-message", role: "status" });
    const add = async (source, name) => {
      if (this.indicators.list.length >= 20) { message.textContent = "You can have up to 20 indicators on the chart."; return; }
      await this.indicators.add(source);
      message.textContent = `Added ${name}.`;
    };
    const show = () => {
      const find = search.value.trim().toLowerCase();
      const match = (name) => name.toLowerCase().includes(find);
      const scripts = Scripts.all().filter((s) => match(s.name));
      const built = Object.entries(BUILT_IN).filter(([, d]) => match(d.name));
      results.replaceChildren(
        el("h3", {}, "My indicators"),
        ...(scripts.length ? scripts.map((s) => el("div", { class: "result" },
          el("button", { type: "button", class: "result-name", onclick: () => add(s.id, s.name) }, s.name),
          el("button", { type: "button", class: "text-button", onclick: () => this.openEditor(s) }, "Edit"),
          el("button", { type: "button", class: "text-button", onclick: () => {
            for (const item of this.indicators.list.filter((i) => i.source === s.id)) this.indicators.remove(item);
            Scripts.remove(s.id);
            show();
          } }, "Delete"))) : [el("p", { class: "quiet" }, find ? "None match." : "Nothing here yet. Upload a file or write one.")]),
        el("h3", {}, "Built in"),
        ...(built.length ? built.map(([id, d]) => el("div", { class: "result" },
          el("button", { type: "button", class: "result-name", onclick: () => add(id, d.name) }, d.name))) : [el("p", { class: "quiet" }, "None match.")]),
      );
    };
    const file = el("input", { type: "file", accept: ".js,.txt,text/javascript,text/plain", hidden: true, onchange: async () => {
      const chosen = file.files[0];
      file.value = "";
      if (!chosen) return;
      message.textContent = "Checking the file...";
      try {
        if (chosen.size > Scripts.MAX_SIZE) throw new Error("That file is too big. The limit is 100 KB.");
        const script = await Scripts.save(await chosen.text());
        await add(script.id, script.name);
        show();
      } catch (error) { message.textContent = `Couldn't add it. ${error.message}`; }
    } });
    this.openWindow("Indicators",
      el("div", { class: "window-tools" }, search,
        el("button", { type: "button", class: "text-button strong", onclick: () => file.click() }, "Upload file"),
        el("button", { type: "button", class: "text-button", onclick: () => this.openEditor() }, "Write your own"), file),
      message, results);
    show();
    search.focus();
  }

  openEditor(script = null) {
    const code = el("textarea", { class: "code", spellcheck: false, value: script?.code ?? TEMPLATE, "aria-label": "Indicator code" });
    const message = el("p", { class: "window-message", role: "status" });
    const save = el("button", { type: "button", class: "text-button strong", onclick: async () => {
      save.disabled = true;
      message.textContent = "Testing...";
      try {
        const saved = await Scripts.save(code.value, script?.id);
        const onChart = this.indicators.list.filter((i) => i.source === saved.id);
        for (const item of onChart) this.indicators.remove(item);
        await this.indicators.add(saved.id);
        script = saved;
        message.textContent = `Saved ${saved.name} and added it to the chart.`;
      } catch (error) { message.textContent = `Couldn't save it. ${error.message}`; }
      save.disabled = false;
    } }, "Save and add to chart");
    const download = el("button", { type: "button", class: "text-button", onclick: () => {
      const link = el("a", { href: URL.createObjectURL(new Blob([code.value], { type: "text/javascript" })), download: "my-indicator.js" });
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } }, "Download");
    this.openWindow(script ? "Edit indicator" : "Write an indicator",
      el("p", { class: "quiet" }, "Written in JavaScript. Helpers on ta: sma, ema, rma, wma, rsi, macd, atr, tr, stdev, highest, lowest, sum, change, crossover, crossunder."),
      code, message,
      el("div", { class: "window-tools" }, save, download, el("button", { type: "button", class: "text-button", onclick: () => this.openIndicators() }, "Back to list")));
  }
}
