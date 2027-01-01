// Drawing tools. Each tool turns its points into simple shapes (lines, boxes,
// text), which are used both to draw it and to tell when it is clicked.
//
// points: how many clicks the tool needs. "drag" is freehand, "open" keeps
// going until you double-click or press Enter.
const TOOLS = {
  trend: { label: "Trend line", points: 2 },
  ray: { label: "Ray", points: 2 },
  extended: { label: "Extended line", points: 2 },
  horizontal: { label: "Horizontal line", points: 1 },
  horizontalRay: { label: "Horizontal ray", points: 1 },
  vertical: { label: "Vertical line", points: 1 },
  channel: { label: "Parallel channel", points: 3 },
  fib: { label: "Fib retracement", points: 2 },
  pattern: { label: "XABCD pattern", points: 5 },
  path: { label: "Path", points: "open" },
  long: { label: "Long position", points: 1 },
  short: { label: "Short position", points: 1 },
  priceRange: { label: "Price range", points: 2 },
  barRange: { label: "Bar range", points: 2 },
  profile: { label: "Fixed range volume profile", points: 2 },
  brush: { label: "Brush", points: "drag" },
  rectangle: { label: "Rectangle", points: 2 },
  text: { label: "Text", points: 1 },
  emoji: { label: "Emoji", points: 1 },
  measure: { label: "Measure", points: 2 },
  zoom: { label: "Zoom in", points: 2 },
};
const points = (value) => `${value.toLocaleString("en-US", { maximumFractionDigits: 2 })} pts`;

class Drawings {
  constructor(view, box, onChange) {
    this.view = view;
    this.box = box;
    this.onChange = onChange;
    this.items = [];
    this.undoList = [];
    this.redoList = [];
    this.saved = "[]";
    this.tool = null;
    this.draft = null;
    this.selected = null;
    this.drag = null;
    this.locked = this.hidden = false;
    this.usePreferences();

    this.canvas = document.createElement("canvas");
    this.canvas.className = "drawing-layer";
    box.append(this.canvas);
    this.stopper = new AbortController();
    const on = (target, type, fn, options = {}) => target.addEventListener(type, fn, { signal: this.stopper.signal, ...options });
    on(box, "pointerdown", (e) => this.down(e), { capture: true });
    on(window, "pointermove", (e) => this.move(e));
    on(window, "pointerup", (e) => this.up(e));
    on(window, "pointercancel", () => { this.busy = false; this.drag = null; });
    on(box, "dblclick", (e) => this.doubleClick(e), { capture: true });
    // While drawing, keep the chart underneath from scrolling.
    for (const type of ["mousedown", "touchstart"]) {
      on(box, type, (e) => { if (this.busy) e.stopPropagation(); }, { capture: true });
    }
    const frame = () => {
      if (this.stopper.signal.aborted) return;
      this.render();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  // Starting choices from the settings page.
  usePreferences() {
    const { magnet, stay, allTimeframes, emoji } = Layout.data.tools;
    Object.assign(this, { magnet, stay, allTimeframes, emoji });
  }

  destroy() {
    this.stopper.abort();
    this.canvas.remove();
    this.editor?.remove();
  }

  // ---------- Tools and history ----------

  pick(tool) {
    this.tool = tool;
    this.draft = null;
    this.selected = null;
    this.changed();
  }
  changed() { this.dirty = true; this.onChange(); }
  commit() {
    const now = JSON.stringify(this.items);
    if (now !== this.saved) {
      this.undoList.push(this.saved);
      if (this.undoList.length > 100) this.undoList.shift();
      this.redoList = [];
      this.saved = now;
    }
    this.changed();
  }
  travel(from, to) {
    if (!from.length) return;
    to.push(this.saved);
    this.saved = from.pop();
    this.items = JSON.parse(this.saved);
    this.selected = this.draft = null;
    this.changed();
  }
  undo() { this.travel(this.undoList, this.redoList); }
  redo() { this.travel(this.redoList, this.undoList); }
  removeSelected() {
    if (!this.selected || this.locked) return;
    this.items = this.items.filter((d) => d !== this.selected);
    this.selected = null;
    this.commit();
  }
  clear() { this.items = []; this.selected = this.draft = null; this.commit(); }

  // ---------- Mouse and touch ----------

  position(event) {
    const box = this.canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }
  toPoint({ x, y }, exact = false) {
    let price = this.view.priceAt(y);
    const time = this.view.timeAt(x, exact);
    if (this.magnet && !exact) {
      const bar = this.view.bars[this.view.indexOf(time)];
      if (bar) {
        const near = [bar.open, bar.high, bar.low, bar.close].map((p) => ({ p, gap: Math.abs(this.view.yOf(p) - y) })).sort((a, b) => a.gap - b.gap)[0];
        if (near.gap < 24) price = near.p;
      }
    }
    return { t: time, p: price };
  }
  inside({ x, y }) { return x >= 0 && y >= 0 && x <= this.view.width && y <= this.view.height; }

  down(event) {
    if (event.button !== 0 || event.target.closest?.("[data-ui]") || !this.view.measure()) return;
    const at = this.position(event);
    if (!this.inside(at)) return;
    this.finishText();
    if (this.temporary) { this.temporary = null; this.dirty = true; }
    if (event.shiftKey && !this.tool) this.tool = "measure";

    if (this.tool) {
      this.busy = true;
      this.start = at;
      const need = TOOLS[this.tool].points;
      const point = this.toPoint(at, need === "drag");
      if (this.draft) {
        this.draft.points[this.draft.points.length - 1] = point;
        this.placed = true;
      } else {
        const { color, width, dashed } = Layout.data.tools;
        this.draft = { type: this.tool, points: [point], color: color || this.view.theme.ink, width, dashed, size: this.view.size };
        if (need !== 1 && need !== "drag") this.draft.points.push({ ...point });
        this.placed = false;
      }
      this.dirty = true;
      return;
    }
    const hit = this.hit(at);
    if (hit) {
      this.busy = true;
      this.selected = hit.item;
      if (!this.locked) this.drag = { ...hit, from: this.toPoint(at, true), before: JSON.stringify(hit.item.points) };
      this.changed();
    } else if (this.selected) {
      this.selected = null;
      this.changed();
    }
  }

  move(event) {
    const at = this.position(event);
    if (this.drag && this.view.measure()) {
      const { item, handle, from, before } = this.drag;
      const original = JSON.parse(before);
      if (handle >= 0) {
        item.points[handle] = this.toPoint(at, item.type === "brush");
      } else {
        const to = this.toPoint(at, true);
        const size = this.view.size;
        const dt = item.type === "brush" ? to.t - from.t : Math.round((to.t - from.t) / size) * size;
        item.points = original.map(({ t, p }) => ({ t: t + dt, p: p + to.p - from.p }));
      }
      this.dirty = true;
    } else if (this.draft && this.view.measure()) {
      const need = TOOLS[this.draft.type].points;
      if (need === "drag") {
        if (this.busy) this.draft.points.push(this.toPoint(at, true));
      } else if (need !== 1) this.draft.points[this.draft.points.length - 1] = this.toPoint(at);
      this.dirty = true;
    } else if (event.buttons === 0 && this.box.contains(event.target)) {
      const over = !this.tool && this.inside(at) && this.view.measure() && this.hit(at);
      this.box.classList.toggle("over-drawing", !!over);
    }
  }

  up(event) {
    if (!this.busy) return;
    this.busy = false;
    if (this.drag) {
      this.drag = null;
      this.commit();
      return;
    }
    if (!this.draft) return;
    const at = this.position(event);
    const dragged = Math.hypot(at.x - this.start.x, at.y - this.start.y) > 6;
    const need = TOOLS[this.draft.type].points;
    const count = this.draft.points.length;
    if (need === 1 || need === "drag") this.finish();
    else if (this.placed || dragged) {
      // Either a second click, or press-drag-release for the first two points.
      if (need !== "open" && count >= need) this.finish();
      else this.draft.points.push({ ...this.draft.points[count - 1] });
    }
  }

  doubleClick(event) {
    if (this.draft?.type === "path") {
      event.stopPropagation();
      this.draft.points.splice(-2); // the double click added two extra points
      if (this.draft.points.length > 1) this.finish();
      else this.pick(null);
    } else if (this.selected?.type === "text" && !this.locked) {
      event.stopPropagation();
      this.editText(this.selected);
    }
  }

  // Returns true if the key was used.
  key(event) {
    const command = event.metaKey || event.ctrlKey;
    if (command && event.key.toLowerCase() === "z") event.shiftKey ? this.redo() : this.undo();
    else if (event.key === "Escape" && (this.tool || this.selected || this.temporary)) { this.temporary = null; this.pick(null); }
    else if (event.key === "Enter" && this.draft?.type === "path" && this.draft.points.length > 2) { this.draft.points.pop(); this.finish(); }
    else if (["Delete", "Backspace"].includes(event.key) && this.selected) this.removeSelected();
    else return false;
    return true;
  }

  finish() {
    const item = this.draft;
    this.draft = null;
    const { view } = this;
    if (item.type === "zoom") {
      const range = item.points.map((p) => view.indexOf(p.t)).sort((a, b) => a - b);
      if (range[1] - range[0] >= 2) view.chart.timeScale().setVisibleLogicalRange({ from: range[0], to: range[1] });
    } else if (item.type === "measure") {
      this.temporary = item;
    } else {
      if (item.type === "long" || item.type === "short") {
        // The target starts further away than the stop, by the chosen ratio.
        const risk = Math.abs(view.priceAt(0) - view.priceAt(view.height)) * 0.08;
        const side = item.type === "long" ? 1 : -1;
        const [{ t, p }] = item.points;
        const end = t + view.size * Math.max(5, Math.round(140 / view.spacing));
        item.points = [{ t, p }, { t: end, p: p + side * risk * Layout.data.tools.ratio }, { t: end, p: p - side * risk }];
      }
      if (item.type === "emoji") item.text = this.emoji;
      if (item.type === "brush" && item.points.length < 2) item.points.push({ ...item.points[0], t: item.points[0].t + view.size * 0.2 });
      this.items.push(item);
      this.selected = item.type === "brush" ? null : item;
      if (item.type === "text") { item.text = ""; this.editText(item); }
    }
    if (!this.stay || ["zoom", "measure", "text"].includes(item.type)) this.tool = null;
    else this.selected = null;
    if (item.type !== "text") this.commit();
    else this.changed();
  }

  editText(item) {
    this.finishText();
    this.view.measure();
    const input = document.createElement("input");
    input.className = "text-editor";
    input.dataset.ui = "";
    input.maxLength = 120;
    input.value = item.text;
    input.setAttribute("aria-label", "Drawing text");
    input.style.left = `${this.view.xOf(item.points[0].t)}px`;
    input.style.top = `${this.view.yOf(item.points[0].p) - 16}px`;
    input.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" || e.key === "Escape") this.finishText();
    });
    input.addEventListener("blur", () => this.finishText());
    this.editor = input;
    this.editing = item;
    this.box.append(input);
    setTimeout(() => input.focus());
  }
  finishText() {
    if (!this.editor) return;
    const { editor, editing } = this;
    this.editor = this.editing = null;
    editing.text = editor.value.trim();
    editor.remove();
    if (!editing.text) {
      this.items = this.items.filter((d) => d !== editing);
      if (this.selected === editing) this.selected = null;
    }
    this.commit();
  }

  // ---------- Turning a drawing into shapes ----------

  shapes(item) {
    const { view } = this;
    const exact = item.type === "brush";
    const at = item.points.map(({ t, p }) => ({ x: view.xOf(t, exact), y: view.yOf(p) }));
    if (at.some(({ x, y }) => y === null || !Number.isFinite(x))) return { at: [], list: [] };
    const [a, b, c] = at;
    const W = view.width, H = view.height;
    const list = [];
    const line = (from, to, extra) => list.push({ kind: "path", points: [from, to], ...extra });
    const path = (pts, extra) => list.push({ kind: "path", points: pts, ...extra });
    const box = (x1, y1, x2, y2, extra) => list.push({ kind: "box", x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1), ...extra });
    const text = (x, y, value, extra) => list.push({ kind: "text", x, y, value, ...extra });
    const beyond = (from, to) => {
      const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const k = (W + H) * 4 / length;
      return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
    };
    const [pa, pb] = item.points;
    const arrow = (from, to) => {
      const angle = Math.atan2(to.y - from.y, to.x - from.x);
      path([-0.5, 0, 0.5].map((turn) => (turn ? { x: to.x - 11 * Math.cos(angle + turn), y: to.y - 11 * Math.sin(angle + turn) } : to)));
    };

    switch (item.type) {
      case "trend": line(a, b); break;
      case "ray": line(a, beyond(a, b)); break;
      case "extended": line(beyond(b, a), beyond(a, b)); break;
      case "horizontal": line({ x: 0, y: a.y }, { x: W, y: a.y }); break;
      case "horizontalRay": line(a, { x: Math.max(W, a.x), y: a.y }); break;
      case "vertical": line({ x: a.x, y: 0 }, { x: a.x, y: H }); break;
      case "channel": {
        line(a, b);
        if (c) {
          const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x);
          const shift = c.y - (a.y + slope * (c.x - a.x));
          const [a2, b2] = [a, b].map(({ x, y }) => ({ x, y: y + shift }));
          path([a, b, b2, a2], { fill: `${item.color}22`, line: false });
          line(a2, b2);
          line({ x: a.x, y: a.y + shift / 2 }, { x: b.x, y: b.y + shift / 2 }, { dash: [5, 5], width: 1 });
        }
        break;
      }
      case "fib": {
        const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
        line(a, b, { dash: [4, 4], width: 1 });
        for (const level of Layout.data.tools.fib) {
          const y = b.y + (a.y - b.y) * level;
          line({ x: left, y }, { x: right, y }, { width: Math.min(item.width, 2) });
          text(left - 6, y, String(level), { align: "right", size: 11 });
        }
        break;
      }
      case "pattern":
        for (let i = 0; i + 2 < at.length; i += 2) path(at.slice(i, i + 3), { fill: `${item.color}2e`, line: false });
        path(at);
        at.forEach((p, i) => text(p.x, p.y + (p.y <= (at[i + 1] ?? at[i - 1] ?? p).y ? -14 : 14), "XABCD"[i], { align: "center", bold: true }));
        break;
      case "path":
        path(at);
        if (at.length > 1) arrow(at[at.length - 2], at[at.length - 1]);
        break;
      case "brush": path(at); break;
      case "rectangle": box(a.x, a.y, b.x, b.y, { fill: `${item.color}26` }); break;
      case "long":
      case "short": {
        if (!c) { line(a, { x: a.x + 20, y: a.y }); break; }
        const right = b.x;
        box(a.x, a.y, right, b.y, { fill: "#12b88a55", line: false, solid: true });
        box(a.x, a.y, right, c.y, { fill: "#f5334f55", line: false, solid: true });
        line(a, { x: right, y: a.y });
        const gain = Math.abs(pb.p - pa.p), risk = Math.abs(item.points[2].p - pa.p);
        const middle = (a.x + right) / 2;
        text(middle, b.y + (b.y < a.y ? -12 : 12), `Target ${points(gain)}`, { align: "center", badge: "#087f5f" });
        text(middle, c.y + (c.y < a.y ? -12 : 12), `Stop ${points(risk)}`, { align: "center", badge: "#c0213a" });
        text(middle, a.y, `Risk/reward ${risk ? (gain / risk).toFixed(2) : "-"}`, { align: "center", badge: "#22262f" });
        break;
      }
      case "priceRange":
      case "barRange":
      case "measure": {
        const up = pb.p >= pa.p;
        const tint = item.type === "measure" ? (up ? "#2f6bff" : "#f5334f") : item.color;
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        box(a.x, a.y, b.x, b.y, { fill: `${tint}30`, line: false, solid: true });
        if (item.type !== "barRange") {
          line({ x: middle.x, y: a.y }, { x: middle.x, y: b.y }, { color: tint });
          arrow({ x: middle.x, y: a.y }, { x: middle.x, y: b.y });
          line({ x: a.x, y: a.y }, { x: b.x, y: a.y }, { color: tint });
          line({ x: a.x, y: b.y }, { x: b.x, y: b.y }, { color: tint });
        }
        if (item.type !== "priceRange") {
          line({ x: a.x, y: middle.y }, { x: b.x, y: middle.y }, { color: tint });
          arrow({ x: a.x, y: middle.y }, { x: b.x, y: middle.y });
          line({ x: a.x, y: a.y }, { x: a.x, y: b.y }, { color: tint });
          line({ x: b.x, y: a.y }, { x: b.x, y: b.y }, { color: tint });
        }
        const bars = `${Math.round((pb.t - pa.t) / view.size)} bars`;
        const label = { priceRange: points(pb.p - pa.p), barRange: bars, measure: `${points(pb.p - pa.p)}, ${bars}` }[item.type];
        text(middle.x, Math.max(a.y, b.y) + 16, label, { align: "center", badge: "#22262f" });
        break;
      }
      case "profile": {
        const from = Math.max(0, view.indexOf(Math.min(pa.t, pb.t))), to = view.indexOf(Math.max(pa.t, pb.t));
        const bars = view.bars.slice(from, to + 1);
        const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x);
        if (!bars.length) { box(a.x, a.y, b.x, b.y); break; }
        const high = Math.max(...bars.map((bar) => bar.high)), low = Math.min(...bars.map((bar) => bar.low));
        const rows = 24, step = (high - low) / rows || 1;
        const volume = Array(rows).fill(0);
        for (const bar of bars) {
          const first = Math.min(rows - 1, Math.floor((bar.low - low) / step));
          const last = Math.min(rows - 1, Math.floor((bar.high - low) / step));
          for (let r = first; r <= last; r++) volume[r] += bar.volume / (last - first + 1);
        }
        const most = Math.max(...volume);
        volume.forEach((amount, r) => {
          const top = view.yOf(low + (r + 1) * step), bottom = view.yOf(low + r * step);
          box(left, top + 0.5, left + (right - left) * 0.7 * (amount / most), bottom - 0.5, { fill: amount === most ? "#ffc53dcc" : "#5cc8ff88", line: false, solid: true });
        });
        const busiest = low + (volume.indexOf(most) + 0.5) * step;
        line({ x: left, y: view.yOf(busiest) }, { x: right, y: view.yOf(busiest) }, { color: "#ffc53d" });
        box(left, view.yOf(high), right, view.yOf(low), { dash: [3, 4], width: 1 });
        break;
      }
      case "text": if (item !== this.editing) text(a.x + 9, a.y, item.text || "", { size: 15 }); break;
      case "emoji": text(a.x, a.y, item.text || this.emoji, { size: 30, align: "center" }); break;
      case "zoom": box(a.x, 0, b.x, H, { fill: "#2f6bff33" }); break;
    }
    return { at, list };
  }

  // ---------- Painting ----------

  visible() {
    if (this.hidden) return [];
    return this.items.filter((d) => this.allTimeframes || d.size === this.view.size);
  }

  render() {
    const { view, canvas } = this;
    if (!view.measure()) return;
    const W = Math.round(view.width), H = Math.round(view.height), ratio = devicePixelRatio || 1;
    // Redraw only when something moved.
    const state = [W, H, ratio, view.startX, view.spacing, view.yOf(20000), view.yOf(10000), view.bars.length, view.bars[0].time].join();
    if (state === this.lastState && !this.dirty) return;
    this.lastState = state;
    this.dirty = false;
    if (canvas.width !== Math.round(W * ratio) || canvas.height !== Math.round(H * ratio)) {
      canvas.width = Math.round(W * ratio);
      canvas.height = Math.round(H * ratio);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = ctx.lineJoin = "round";
    for (const item of [...this.visible(), this.draft, this.temporary]) {
      if (!item) continue;
      const { at, list } = this.shapes(item);
      for (const shape of list) this.paint(ctx, item, shape);
      if (item === this.selected && item.type !== "brush") {
        for (const { x, y } of at) {
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fillStyle = "#ffffff";
          ctx.strokeStyle = "#2f6bff";
          ctx.lineWidth = 2;
          ctx.setLineDash([]);
          ctx.fill();
          ctx.stroke();
        }
      }
    }
  }

  paint(ctx, item, shape) {
    ctx.strokeStyle = shape.color || item.color;
    ctx.lineWidth = shape.width || item.width;
    ctx.setLineDash(shape.dash || (item.dashed ? [8, 6] : []));
    if (shape.kind === "text") {
      const size = shape.size || 12;
      ctx.font = `${shape.bold || shape.badge ? 600 : 400} ${size}px system-ui, sans-serif`;
      ctx.textBaseline = "middle";
      ctx.textAlign = shape.align || "left";
      const width = ctx.measureText(shape.value).width;
      const left = shape.align === "center" ? shape.x - width / 2 : shape.align === "right" ? shape.x - width : shape.x;
      if (shape.badge) {
        ctx.fillStyle = shape.badge;
        ctx.beginPath();
        ctx.roundRect(left - 6, shape.y - size * 0.75, width + 12, size * 1.5, 4);
        ctx.fill();
      }
      ctx.fillStyle = shape.badge ? "#ffffff" : item.color;
      ctx.fillText(shape.value, shape.x, shape.y);
      return;
    }
    ctx.beginPath();
    if (shape.kind === "box") ctx.rect(shape.x, shape.y, shape.w, shape.h);
    else shape.points.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (shape.fill) { ctx.fillStyle = shape.fill; ctx.fill(); }
    if (shape.line !== false) ctx.stroke();
  }

  // ---------- Finding what was clicked ----------

  hit({ x, y }) {
    const near = (a, b) => {
      const dx = b.x - a.x, dy = b.y - a.y;
      const k = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - a.x - k * dx, y - a.y - k * dy) < 7;
    };
    const ctx = this.canvas.getContext("2d");
    for (const item of this.visible().reverse()) {
      const { at, list } = this.shapes(item);
      if (item === this.selected && item.type !== "brush") {
        const handle = at.findIndex((p) => Math.hypot(p.x - x, p.y - y) < 10);
        if (handle >= 0) return { item, handle };
      }
      for (const shape of list) {
        let found = false;
        if (shape.kind === "path") {
          if (shape.line !== false) for (let i = 1; i < shape.points.length && !found; i++) found = near(shape.points[i - 1], shape.points[i]);
        } else if (shape.kind === "box") {
          const { x: l, y: t, w, h } = shape;
          const within = x > l - 6 && x < l + w + 6 && y > t - 6 && y < t + h + 6;
          const deep = x > l + 6 && x < l + w - 6 && y > t + 6 && y < t + h - 6;
          found = within && (shape.solid || !deep);
        } else {
          const size = shape.size || 12;
          ctx.font = `600 ${size}px system-ui, sans-serif`;
          const w = ctx.measureText(shape.value).width;
          const left = shape.align === "center" ? shape.x - w / 2 : shape.align === "right" ? shape.x - w : shape.x;
          found = x > left - 6 && x < left + w + 6 && Math.abs(y - shape.y) < size;
        }
        if (found) return { item, handle: -1 };
      }
    }
    return null;
  }
}
Layout.load(); // needs the list of tools above
