// The trading screen: toolbars, drawing tools and menus around the chart.

const TOOL_GROUPS = [
  ["trend", "ray", "extended", "horizontal", "horizontalRay", "vertical", "channel"],
  ["fib"],
  ["pattern", "path"],
  ["long", "short", "priceRange", "barRange", "profile"],
  ["brush", "rectangle"],
  ["text"],
  ["emoji"],
];

class Terminal extends Desk {
  constructor(root, market) {
    super(root, market);
    this.drawings = new Drawings(this.view, this.chartBox, () => this.refresh());
    this.buildTopBar();
    this.buildRail();
    this.buildFavorites();
    this.applyStyle(false);
    this.refresh();
    this.loadIndicators();
    addEventListener("keydown", (e) => {
      if (e.target.closest("input, textarea, select, dialog, .menu")) return;
      if (this.drawings.key(e)) e.preventDefault();
    }, { signal: this.stopper.signal });
  }

  async reload() {
    this.drawings.usePreferences();
    this.buildFavorites();
    await super.reload();
  }

  tick(second) {
    this.view.addTick(second);
    this.drawings.dirty = true;
  }

  // Draws the chart again after missed prices were filled in.
  redraw() {
    this.view.setTimeframe(Layout.data.timeframe);
    this.indicators.tick(true);
    this.drawings.dirty = true;
  }

  destroy() {
    this.drawings.destroy();
    super.destroy();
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
      el("span", { class: "symbol" }, this.view.market.label ?? "NQ"),
      iconButton("candles", "Chart type", (e) => this.typeMenu(e.currentTarget)),
      el("span", { class: "divider" }),
      el("div", { class: "frames", role: "group", "aria-label": "Timeframe" }, ...frames),
      el("span", { class: "divider" }),
      el("button", { type: "button", class: "text-button", onclick: () => this.openIndicators() }, icon("indicators"), "Indicators"),
      el("button", { type: "button", class: "text-button", onclick: (e) => this.presetMenu(e.currentTarget) }, "Presets"),
      iconButton("settings", "Background and colors", (e) => this.styleMenu(e.currentTarget)),
      iconButton("reset", "Reset view", () => this.view.resetView()),
      el("span", { class: "divider" }), this.undoButton, this.redoButton,
    );
  }

  presetMenu(anchor) {
    showMenu(anchor, ...Presets.all().map((preset) => el("button", {
      type: "button", class: "menu-item",
      onclick: () => { closeMenu(); Presets.use(preset); this.reload(); },
    }, preset.name)));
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
    this.root.querySelector(".favorites")?.remove();
    this.toolButtons = this.toolButtons.filter((button) => button.isConnected);
    if (!Layout.data.tools.favorites.length) return;
    const grip = el("span", { class: "grip", title: "Drag to move" }, icon("grip"));
    const bar = el("div", { class: "favorites", "data-ui": "", role: "toolbar", "aria-label": "Favorite tools" }, grip,
      ...Layout.data.tools.favorites.map((tool) => {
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

}
