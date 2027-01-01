// Your open position on the chart, with a stop loss and a take profit you can
// drag. Pull SL or TP off the position's tag, or drag the position's line
// itself. Tags show dollars and points, never the price.

// A small mark on each tag, one for each theme.
const MARKS = {
  ink: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3a4.500 4.500 0 0 1 0 9a4.500 4.500 0 0 0 0 9",
  space: "M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M7.500 14.500C3.500 17 2 19 3 20s6-1 11-5s8-9 7-10.500s-3-.5-5.500 1",
  samurai: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 8.500l2 3.500l-2 3.500l-2-3.500zM4 12h3M17 12h3",
  wallstreet: "M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 1 0 0-17M15 9c-.5-1.300-1.600-1.800-3-1.800c-1.700 0-3 .8-3 2.300c0 3.200 6.200 1.600 6.200 5c0 1.500-1.400 2.400-3.200 2.400c-1.600 0-2.800-.7-3.300-2M12 5.500v13",
  anime: "M12 20C5 15 3 11.500 3 8.300a4.600 4.600 0 0 1 9-1.300a4.600 4.600 0 0 1 9 1.300C21 11.500 19 15 12 20z",
  pirate: "M12 7v14M8 11h8M4 14c0 4.500 4 7 8 7s8-2.500 8-7M12 7a2.300 2.300 0 1 0 0-4.600a2.300 2.300 0 1 0 0 4.600",
};
const TICK = 0.25; // the smallest step in price
const toTick = (price) => Math.round(price / TICK) * TICK;

class Brackets {
  // trader and market are the match's own. closed(reason, amount) is called
  // after a stop or target has closed the position, and placed() when you move one.
  // moved() is called whenever you change a level, so the server can be told.
  constructor(view, area, { trader, market, flatten, closed, placed = () => {}, moved = () => {}, theme = Look.data.theme }) {
    Object.assign(this, { view, area, trader, market, flatten, closed, placed, moved });
    this.stop = this.target = this.trail = this.drag = null;
    this.side = 0;
    this.stopper = new AbortController();
    const mark = () => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 24 24");
      svg.setAttribute("aria-hidden", "true");
      svg.innerHTML = `<path d="${MARKS[theme]}"/>`;
      return svg;
    };
    const button = (text, label, onclick) => el("button", { type: "button", title: label, "aria-label": label, onclick }, text);
    const pull = (kind, text, label) => {
      const chip = el("button", { type: "button", class: `pull ${kind}`, title: `Drag to set ${label}`, "aria-label": `Set ${label}` }, text);
      chip.addEventListener("pointerdown", (e) => this.grab(e, kind, true));
      // A key press has no drag, so it sets a sensible starting distance.
      chip.addEventListener("keydown", (e) => { if (["Enter", " "].includes(e.key)) { e.preventDefault(); this.place(kind); } });
      return chip;
    };
    const level = (kind, ...tag) => {
      const line = el("i", { class: "level-line" }), grip = el("div", { class: "level-grip" });
      const box = el("div", { class: "level-tag" }, mark(), ...tag);
      const node = el("div", { class: `level ${kind}`, hidden: true }, line, grip, box);
      grip.addEventListener("pointerdown", (e) => this.grab(e, kind));
      box.addEventListener("pointerdown", (e) => { if (!e.target.closest("button")) this.grab(e, kind); });
      return { node, tag: box };
    };

    this.words = { entry: el("b"), entryMoney: el("span", { class: "number" }), stop: el("span", { class: "number" }), stopFar: el("small"), target: el("span", { class: "number" }), targetFar: el("small") };
    const w = this.words;
    this.pulls = { stop: pull("stop", "SL", "a stop loss"), target: pull("target", "TP", "a take profit") };
    this.evenButton = button("BE", "Move the stop to break even", () => this.breakEven());
    this.trailButton = button("Trail", "Make the stop follow the price", () => this.toggleTrail());
    this.parts = {
      entry: level("entry", w.entry, w.entryMoney, this.pulls.stop, this.pulls.target),
      stop: level("stop", el("b", {}, "SL"), w.stop, w.stopFar, this.evenButton, this.trailButton, button("✕", "Remove the stop loss", () => this.clear("stop"))),
      target: level("target", el("b", {}, "TP"), w.target, w.targetFar, button("✕", "Remove the take profit", () => this.clear("target"))),
    };
    for (const kind of ["stop", "target"]) {
      const { tag } = this.parts[kind];
      tag.tabIndex = 0;
      tag.setAttribute("role", "slider");
      tag.setAttribute("aria-orientation", "vertical");
      tag.setAttribute("aria-label", kind === "stop" ? "Stop loss" : "Take profit");
      tag.addEventListener("keydown", (e) => this.nudge(e, kind));
    }
    this.zones = { stop: el("i", { class: "zone stop" }), target: el("i", { class: "zone target" }) };
    this.layer = el("div", { class: "brackets", "data-ui": "", "data-theme": theme }, this.zones.stop, this.zones.target, this.parts.target.node, this.parts.stop.node, this.parts.entry.node);
    area.append(this.layer);

    const on = (type, fn) => addEventListener(type, fn, { signal: this.stopper.signal });
    on("pointermove", (e) => this.pullTo(e));
    on("pointerup", () => this.release());
    on("pointercancel", () => { this.drag = null; });
    on("keydown", (e) => { if (e.key === "Escape" && this.drag) { this.drag = null; e.stopImmediatePropagation(); } });
    const frame = () => {
      if (this.stopper.signal.aborted) return;
      this.render();
      requestAnimationFrame(frame);
    };
    frame();
  }

  // ---------- Rules ----------

  // What a level is worth if the whole position closes there.
  worth(level) { return (level - this.trader.average) * this.trader.position * this.trader.point; }
  // A stop has to sit behind the price, and a target ahead of it.
  allowed(kind, level) {
    const { price } = this.market, ahead = kind === "target" ? this.side : -this.side;
    return ahead > 0 ? Math.max(level, toTick(price) + TICK) : Math.min(level, toTick(price) - TICK);
  }
  // Call after every trade. Closing or turning round clears the levels.
  changed() {
    const side = Math.sign(this.trader.position);
    if (side !== this.side) { this.stop = this.target = this.trail = this.drag = null; this.side = side; }
  }
  // Call on every tick. A stop fills at the price of that moment, like a real
  // one. A target fills at its own price.
  check() {
    if (!this.side) return;
    this.follow();
    const { price } = this.market, { side } = this;
    const stopped = this.stop !== null && (price - this.stop) * side <= 0;
    const reached = this.target !== null && (price - this.target) * side >= 0;
    if (!stopped && !reached) return;
    const fill = stopped ? price : this.target, amount = this.worth(fill);
    this.flatten(fill);
    this.changed();
    this.closed(stopped ? "stop" : "target", amount);
  }

  // Brings a trailing stop along behind the price.
  follow() {
    if (this.trail === null || this.stop === null) return;
    const follow = toTick(this.market.price - this.side * this.trail);
    if ((follow - this.stop) * this.side > 0) this.stop = follow;
  }

  set(kind, level) {
    this[kind] = this.allowed(kind, level);
    this.placed();
    // While trailing, moving the stop changes how far behind it follows.
    if (kind === "stop" && this.trail !== null) this.trail = Math.abs(this.market.price - this.stop);
    this.moved();
  }
  clear(kind) { this[kind] = null; if (kind === "stop") this.trail = null; this.moved(); }
  // A starting place, a little way off on the screen in use.
  place(kind) {
    const far = Math.abs(this.view.priceAt(0) - this.view.priceAt(this.view.height)) * 0.1;
    const way = kind === "target" ? this.side : -this.side;
    this.set(kind, toTick(this.market.price + way * far));
    this.parts[kind].node.hidden = false;
    this.parts[kind].tag.focus({ preventScroll: true });
  }
  breakEven() {
    if (!this.canBreakEven) return;
    this.stop = this.trader.average;
    this.moved();
  }
  get canBreakEven() { return (this.market.price - this.trader.average) * this.side > 0; }
  toggleTrail() {
    this.trail = this.trail === null ? Math.abs(this.market.price - this.stop) : null;
    this.moved();
  }
  nudge(event, kind) {
    const way = { ArrowUp: 1, ArrowDown: -1 }[event.key];
    if (event.target !== event.currentTarget) return;
    if (way) this.set(kind, this[kind] + way * (event.shiftKey ? 5 : 1));
    else if (["Delete", "Backspace"].includes(event.key)) this.clear(kind);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  // ---------- Dragging ----------

  grab(event, kind, fresh = false) {
    if (event.button !== 0 || !this.side) return;
    event.preventDefault();
    this.drag = { kind, fresh, from: event.clientY, level: null, moved: false };
    this.pullTo(event);
  }
  pullTo(event) {
    const { drag } = this;
    if (!drag) return;
    if (!drag.moved && Math.abs(event.clientY - drag.from) < 4) return;
    drag.moved = true;
    const y = Math.max(0, Math.min(this.view.height, event.clientY - this.area.getBoundingClientRect().top));
    let level = toTick(this.view.priceAt(y));
    // From the position's own line, the way you pull decides which one it is.
    if (drag.kind === "entry" || drag.either) {
      drag.either = true;
      drag.kind = (level - this.market.price) * this.side < 0 ? "stop" : "target";
    }
    // The stop clicks into place at break even.
    const even = this.view.yOf(this.trader.average);
    drag.even = drag.kind === "stop" && this.canBreakEven && Math.abs(even - y) < 9;
    if (drag.even) level = this.trader.average;
    drag.level = this.allowed(drag.kind, level);
  }
  release() {
    const { drag } = this;
    this.drag = null;
    if (!drag || !this.side) return;
    if (drag.moved) this.set(drag.kind, drag.level);
    else if (drag.fresh) this.place(drag.kind);
  }

  // ---------- Drawing ----------

  render() {
    const { side, view, drag, words, parts } = this;
    this.layer.hidden = !side;
    if (!side) return;
    const { theme, width, height } = view, { average, position } = this.trader;
    const levels = { stop: drag?.kind === "stop" && drag.moved ? drag.level : this.stop, target: drag?.kind === "target" && drag.moved ? drag.level : this.target };
    const write = (node, text) => { if (node.textContent !== text) node.textContent = text; };
    this.layer.style.width = `${width}px`;
    this.layer.style.setProperty("--up", theme.up);
    this.layer.style.setProperty("--down", theme.down);
    this.layer.classList.toggle("dragging", !!drag?.moved);

    const entryY = view.yOf(average);
    const put = (kind, y) => {
      const { node } = parts[kind];
      // A level off the screen waits at the edge, so it can always be reached.
      const held = Math.max(16, Math.min(height - 16, y));
      node.classList.toggle("beyond", held !== y);
      node.style.transform = `translateY(${held}px)`;
    };
    parts.entry.node.hidden = entryY === null;
    if (entryY === null) return;
    put("entry", entryY);
    const open = Math.round(this.trader.open(this.market.price));
    write(words.entry, `${side > 0 ? "Long" : "Short"} ${Math.abs(position)}`);
    write(words.entryMoney, money(open, true));
    words.entryMoney.className = `number ${open > 0 ? "good" : open < 0 ? "bad" : ""}`;
    this.pulls.stop.hidden = this.stop !== null;
    this.pulls.target.hidden = this.target !== null;

    for (const kind of ["stop", "target"]) {
      const level = levels[kind], { node, tag } = parts[kind];
      const y = level === null ? null : view.yOf(level);
      node.hidden = y === null;
      this.zones[kind].hidden = y === null;
      if (y === null) continue;
      put(kind, y);
      const worth = Math.round(this.worth(level));
      const even = kind === "stop" && Math.abs(level - average) < TICK / 2;
      const text = even ? "Break even" : kind === "stop" && worth > 0 ? `${money(worth, true)} locked in` : money(worth, true);
      write(words[kind], text);
      write(words[`${kind}Far`], even ? "" : points(Math.abs(toTick(level - average))));
      node.classList.toggle("even", even);
      node.classList.toggle("safe", kind === "stop" && worth > 0 && !even);
      tag.setAttribute("aria-valuenow", String(worth));
      tag.setAttribute("aria-valuetext", text);
      Object.assign(this.zones[kind].style, { top: `${Math.max(0, Math.min(y, entryY))}px`, height: `${Math.abs(Math.min(height, Math.max(0, y)) - Math.min(height, Math.max(0, entryY)))}px` });
      this.zones[kind].classList.toggle("safe", kind === "stop" && worth > 0);
    }
    this.evenButton.disabled = !this.canBreakEven || this.stop === average;
    this.trailButton.setAttribute("aria-pressed", String(this.trail !== null));
  }

  destroy() {
    this.stopper.abort();
    this.layer.remove();
  }
}
