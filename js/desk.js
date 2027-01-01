// A chart with its indicators and their windows. The trading screen builds on
// this, and the settings page uses it for the live preview.
class Desk {
  constructor(root, market) {
    this.root = root;
    this.stopper = new AbortController();
    this.chartBox = root.querySelector("#chart");
    this.view = new ChartView(this.chartBox, market);
    this.scene = new Scene(this.chartBox, { dim: true });
    this.indicators = new Indicators(this.view, () => this.indicatorsChanged());
    this.restoring = true;
  }

  refresh() {} // the trading screen updates its buttons here
  tick(second) { this.view.addTick(second); }

  // Puts the saved setup on the chart, replacing what is there.
  async reload() {
    this.view.setTimeframe(Layout.data.timeframe);
    this.applyStyle(false);
    this.refresh();
    await this.loadIndicators();
    this.view.resetView();
  }
  async loadIndicators() {
    const turn = this.loading = Symbol("loading");
    this.restoring = true;
    const wanted = Layout.data.indicators.slice(0, 20);
    for (const item of [...this.indicators.list]) this.indicators.remove(item);
    for (const saved of wanted) {
      if (saved && typeof saved.source === "string") await this.indicators.add(saved.source, saved);
      if (this.stopper.signal.aborted || this.loading !== turn) return;
    }
    this.restoring = false;
    this.indicatorsChanged();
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
    this.scene.show(this.view.theme.scene);
    this.chartBox.style.setProperty("--chart-text", this.view.theme.text);
    this.chartBox.style.setProperty("--chart-bg", this.view.theme.bg);
    if (this.drawings) this.drawings.dirty = true;
    if (save) Layout.save();
  }

  typeMenu(anchor) {
    showMenu(anchor, ...Object.entries(CHART_TYPES).map(([id, label]) => el("button", {
      type: "button", class: "menu-item", "aria-pressed": String(Layout.data.type === id),
      onclick: () => { Layout.data.type = id; this.applyStyle(); closeMenu(); },
    }, label)));
  }

  styleMenu(anchor) {
    const themes = el("div", { class: "menu-row wraps" }, ...backgrounds().map(([id, theme]) => el("button", {
      type: "button", class: "text-button", "aria-pressed": String(Layout.data.theme === id && !Layout.data.colors.bg),
      onclick: () => { Layout.data.theme = id; Layout.data.colors = {}; this.applyStyle(); closeMenu(); this.styleMenu(anchor); },
    }, theme.label)));
    const dim = el("label", { class: "field" }, "Darken the picture", el("input", {
      type: "range", min: 0, max: 90, value: Look.data.dim,
      oninput: (e) => { Look.data.dim = Number(e.target.value); Look.save(); this.applyStyle(); },
    }));
    const now = this.view.theme;
    const pickers = [["bg", "Plain background color"], ["up", "Rising candles"], ["down", "Falling candles"]].map(([key, label]) =>
      el("label", { class: "field" }, label, el("input", {
        type: "color", value: now[key],
        oninput: (e) => { Layout.data.colors[key] = e.target.value; this.applyStyle(); },
      })));
    const grid = el("label", { class: "field" }, "Grid lines", el("input", {
      type: "checkbox", checked: Layout.data.grid,
      onchange: (e) => { Layout.data.grid = e.target.checked; this.applyStyle(); },
    }));
    showMenu(anchor, themes, now.scene ? dim : null, ...pickers, grid);
  }

  // ---------- Indicators ----------

  indicatorsChanged() {
    if (this.stopper.signal.aborted) return;
    if (this.drawings) this.drawings.dirty = true;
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

  destroy() {
    this.stopper.abort();
    closeMenu();
    for (const dialog of document.querySelectorAll("dialog.window")) dialog.remove();
    this.indicators.destroy();
    this.scene.destroy();
    this.view.destroy();
  }
}
