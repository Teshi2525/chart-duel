// The end of a match. Each theme breaks the chart you just traded in its own
// way, then shows "Passed" or "Try Again" with a way straight into the next
// match. Every scene is timed to the theme's win and lose sounds in music.js.

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOut = (v) => 1 - (1 - clamp01(v)) ** 3;
const easeIn = (v) => clamp01(v) ** 2.4;

// The chart as it looks right now, as one picture the size of the window. With
// fill, the chart is stretched over the whole of it.
function photograph(desk, fill = false) {
  const scale = Math.min(1.5, devicePixelRatio || 1);
  const page = document.createElement("canvas");
  page.width = innerWidth * scale;
  page.height = innerHeight * scale;
  const g = page.getContext("2d");
  g.scale(scale, scale);
  g.fillStyle = "#0c0e12";
  g.fillRect(0, 0, innerWidth, innerHeight);
  const box = desk.chartBox.getBoundingClientRect();
  if (fill) { g.scale(innerWidth / box.width, innerHeight / box.height); g.translate(-box.left, -box.top); }
  g.beginPath();
  g.rect(box.left, box.top, box.width, box.height);
  g.clip();
  g.translate(box.left, box.top);
  const { scene, view } = desk, t = view.theme;
  g.fillStyle = t.bg;
  g.fillRect(0, 0, box.width, box.height);
  if (t.scene && scene.stage) {
    for (const image of scene.stage.children) {
      if (!image.complete || !image.naturalWidth) continue;
      const m = new DOMMatrix(getComputedStyle(image).transform), [ox, oy] = getComputedStyle(image).transformOrigin.split(" ").map(parseFloat);
      g.save();
      g.translate(scene.left + image.offsetLeft + ox, scene.top + image.offsetTop + oy);
      g.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      g.drawImage(image, -ox, -oy, image.offsetWidth, image.offsetHeight);
      g.restore();
    }
    g.fillStyle = `rgb(7 8 14 / ${Look.data.dim / 100})`;
    g.fillRect(0, 0, box.width, box.height);
  }
  g.drawImage(view.chart.takeScreenshot(), 0, 0, box.width, box.height);
  if (desk.drawings) g.drawImage(desk.drawings.canvas, 0, 0, desk.drawings.canvas.offsetWidth, desk.drawings.canvas.offsetHeight);
  return page;
}

// ---------- Things the scenes are made of ----------

const tinted = new Map();
// A soft round puff of smoke in any color.
function smokePuff(color) {
  if (!tinted.has(color)) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const g = c.getContext("2d"), soft = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    soft.addColorStop(0, `${color}ff`); soft.addColorStop(0.45, `${color}66`); soft.addColorStop(1, `${color}00`);
    g.fillStyle = soft;
    g.fillRect(0, 0, 96, 96);
    tinted.set(color, c);
  }
  return tinted.get(color);
}
class Smoke {
  constructor(color, { rise = 90, life = 3.4, size = 120, level = 0.22 } = {}) {
    Object.assign(this, { color, rise, life, size, level, list: [], due: 0 });
  }
  // Adds "rate" puffs a second, each placed by where().
  blow(dt, rate, where) {
    for (this.due += dt * rate; this.due > 1; this.due--) this.list.push({ ...where(), age: 0, phase: between(0, TAU), big: between(0.6, 1.3) });
  }
  draw(g, t, dt) {
    const puff = smokePuff(this.color);
    g.save();
    g.globalCompositeOperation = "lighter";
    for (const p of this.list) {
      p.age += dt;
      const k = p.age / this.life, size = this.size * p.big * (0.5 + k * 1.3);
      p.y -= this.rise * dt * (1.2 - k * 0.5);
      p.x += Math.sin(p.age * 1.7 + p.phase) * 26 * dt + (p.vx ?? 0) * dt;
      p.y += (p.vy ?? 0) * dt;
      g.globalAlpha = Math.max(0, this.level * Math.min(1, p.age * 4) * (1 - k));
      g.drawImage(puff, p.x - size, p.y - size, size * 2, size * 2);
    }
    g.restore();
    this.list = this.list.filter((p) => p.age < this.life);
  }
}
// Things thrown into the air that fall back down.
class Burst {
  constructor() { this.list = []; }
  throw(count, make) { for (let i = 0; i < count; i++) this.list.push({ age: 0, turn: between(0, TAU), spin: between(-5, 5), ...make(i) }); }
  draw(g, dt, h, gravity, paint) {
    for (const p of this.list) {
      p.age += dt;
      p.vy += gravity * dt;
      p.vx *= 1 - 0.35 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.turn += p.spin * dt;
      g.save();
      g.translate(p.x, p.y);
      paint(g, p);
      g.restore();
    }
    this.list = this.list.filter((p) => p.y < h + 80 || p.vy < 0);
  }
}
function coin(g, p) {
  const wide = Math.abs(Math.cos(p.turn));
  g.rotate(0.3);
  g.fillStyle = "#8a5a17";
  g.beginPath(); g.ellipse(2, 2, p.size * Math.max(0.16, wide), p.size, 0, 0, TAU); g.fill();
  g.fillStyle = wide > 0.6 ? "#f7cf62" : "#dba436";
  g.beginPath(); g.ellipse(0, 0, p.size * Math.max(0.12, wide), p.size, 0, 0, TAU); g.fill();
  g.strokeStyle = "#a9741f"; g.lineWidth = p.size * 0.1;
  g.beginPath(); g.ellipse(0, 0, p.size * 0.66 * wide, p.size * 0.66, 0, 0, TAU); g.stroke();
}
// A rough blot of ink, the same shape each time for the same seed.
function blot(g, x, y, size, seed) {
  const random = seeded(seed), bumps = Array.from({ length: 40 }, () => 0.82 + random() * 0.24 + (random() > 0.86 ? random() * 0.24 : 0));
  g.beginPath();
  for (let i = 0; i <= 120; i++) {
    const a = i / 120 * TAU, k = i / 120 * 40, j = Math.floor(k) % 40, f = k % 1, r = size * (bumps[j] + (bumps[(j + 1) % 40] - bumps[j]) * f * f * (3 - 2 * f));
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.fill();
}
// Jagged pieces around the point where something hit.
function shatter(w, h, x, y) {
  const spokes = Array.from({ length: 11 }, (_, i) => (i + between(0.15, 0.85)) / 11 * TAU), far = Math.hypot(w, h), pieces = [];
  spokes.forEach((a, i) => {
    const b = spokes[(i + 1) % 11] + (i === 10 ? TAU : 0), r = Math.min(w, h) * between(0.24, 0.4), at = (angle, d) => [x + Math.cos(angle) * d, y + Math.sin(angle) * d];
    const mid = (a + b) / 2;
    pieces.push({ shape: [[x, y], at(a, r), at(b, r)], mid, near: true }, { shape: [at(a, r), at(a, far), at(b, far), at(b, r)], mid, near: false });
  });
  return pieces.map((p) => ({ ...p, spin: between(-2.4, 2.4), push: between(0.7, 1.3), cx: p.near ? x + Math.cos(p.mid) * 120 : x + Math.cos(p.mid) * Math.min(w, h) * 0.55, cy: p.near ? y + Math.sin(p.mid) * 120 : y + Math.sin(p.mid) * Math.min(w, h) * 0.55 }));
}

// ---------- The scenes ----------
// back: the picture behind. figure: who is in front of it. hit: when the chart
// gives way, in seconds. words: when the lettering arrives. under() draws behind
// the figure and over() in front of it, where the chart's picture is broken up.

const FINISHES = {
  samurai: {
    won: {
      back: "samurai", figure: "samurai-victor", hit: 1, words: 1.35,
      start(s) {
        s.aura = new Smoke("#1fd66b", { rise: 130, size: 170, level: 0.24 });
        s.mist = new Smoke("#2bff88", { rise: 60, size: 130, level: 0.1, life: 4 });
        s.sparks = new Burst();
        // The cut runs up from the left, along the line of his sword.
        const rise = Math.min(s.h * 0.4, s.w * 0.38);
        s.cut = { y0: s.h * 0.5 + rise / 2, y1: s.h * 0.5 - rise / 2 };
        s.angle = Math.atan2(s.cut.y1 - s.cut.y0, s.w);
      },
      under(g, s, t, dt) {
        if (t < 0.9) return;
        const { x, y, w, h } = s.figureBox;
        s.aura.blow(dt, 42 * Math.min(1, s.w / 1200), () => ({ x: x + w * between(0.3, 0.95), y: y + h * between(0.35, 1.02) }));
        s.aura.draw(g, t, dt);
      },
      over(g, s, t, dt) {
        const { w, h, cut, angle } = s;
        if (t < 1) { // the drums build and the chart shakes
          const k = t / 1, shake = k * k * 9;
          s.page(g, [[0, 0], [w, 0], [w, h], [0, h]], { x: between(-shake, shake), y: between(-shake, shake) });
          g.fillStyle = `rgb(0 8 4 / ${0.62 * k})`;
          g.fillRect(0, 0, w, h);
          if (t > 0.87) { // the blade crosses, right to left
            const head = w * (1 - easeOut((t - 0.87) / 0.13) * 1.1), at = (x) => cut.y0 + (cut.y1 - cut.y0) * (x / w);
            const tail = Math.min(w, head + w * 0.75), bend = h * 0.035;
            g.fillStyle = "#eafff2"; g.shadowColor = "#2bff88"; g.shadowBlur = 34;
            g.beginPath(); g.moveTo(head, at(head)); g.quadraticCurveTo((head + tail) / 2, at((head + tail) / 2) - bend, tail, at(tail)); g.quadraticCurveTo((head + tail) / 2, at((head + tail) / 2) + 3, head, at(head)); g.fill();
            g.shadowBlur = 0;
          }
          return;
        }
        if (!s.struck) {
          s.struck = true;
          s.sparks.throw(70, () => { const k = Math.random(); return { x: k * w, y: cut.y0 + (cut.y1 - cut.y0) * k, vx: between(-420, 160), vy: between(-420, 120), size: between(1, 3.4) }; });
        }
        const u = t - 1.1, part = u < 0 ? 0 : easeIn(u / 1.15), slide = easeOut((t - 1) / 1.6) * w * 0.035;
        if (part < 1) {
          const ax = Math.cos(angle), ay = Math.sin(angle), gap = part * h * 1.15 + easeOut((t - 1) / 0.4) * 5;
          const pieces = [[[[0, 0], [w, 0], [w, cut.y1], [0, cut.y0]], -1, -0.16], [[[0, cut.y0], [w, cut.y1], [w, h], [0, h]], 1, 0.1]];
          for (const [shape, way, spin] of pieces) {
            g.save();
            s.page(g, shape, { x: -ax * slide * way + ay * gap * -way, y: -ay * slide * way + ax * gap * way, turn: part * spin, about: [w / 2, h / 2], shade: 0.45 });
            g.restore();
          }
          g.save(); // the burning edge of the cut
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = 1 - clamp01((t - 1) / 1.1);
          g.strokeStyle = "#9dffc4"; g.shadowColor = "#12ff76"; g.shadowBlur = 40; g.lineWidth = 3 + 26 * easeOut((t - 1) / 0.5);
          g.beginPath(); g.moveTo(0, cut.y0); g.lineTo(w, cut.y1); g.stroke();
          g.restore();
        }
        s.flash(g, t - 1, "#dcffe9", 0.28);
        s.mist.blow(dt, 12 * Math.min(1, s.w / 1200), () => ({ x: between(-0.05, 1.05) * w, y: h * between(0.8, 1.1) }));
        s.mist.draw(g, t, dt);
        g.fillStyle = "#a8ffcb";
        s.sparks.draw(g, dt, h, 520, (c, p) => { c.globalAlpha = clamp01(1.8 - p.age); c.fillRect(-p.size, -p.size, p.size * 2, p.size * 2); });
      },
    },
    lost: {
      back: "samurai", figure: "samurai-figure", hit: 0.28, words: 1.25,
      start(s) {
        s.runs = Array.from({ length: 17 }, () => ({ k: between(0.02, 0.98), long: between(0.05, 0.42), speed: between(0.25, 0.8), wide: between(2.5, 8) }));
        s.aura = new Smoke("#8e1016", { rise: 60, size: 190, level: 0.2, life: 4 });
      },
      under(g, s, t, dt) { s.aura.blow(dt, 12, () => ({ x: between(0.2, 1) * s.w, y: s.h * between(0.7, 1.1) })); s.aura.draw(g, t, dt); },
      over(g, s, t) {
        const { w, h } = s, y0 = h * 0.3, y1 = h * 0.68, gone = easeIn((t - 0.75) / 0.95);
        if (gone < 1) {
          const kick = t > 0.28 ? Math.exp(-(t - 0.28) * 9) * 16 : 0;
          for (const [shape, way] of [[[[0, 0], [w, 0], [w, y1], [0, y0]], -1], [[[0, y0], [w, y1], [w, h], [0, h]], 1]]) {
            s.page(g, shape, { x: way * (t > 0.28 ? 7 : 0) + between(-kick, kick), y: gone * h * (way > 0 ? 1.1 : 1.5) + between(-kick, kick), turn: gone * way * 0.12, about: [w / 2, h / 2], shade: 0.5 * clamp01((t - 0.2) / 0.6) });
          }
        }
        if (t < 0.2) return;
        const wipe = easeOut((t - 0.2) / 0.12), fade = 1 - clamp01((t - 1) / 1.2) * 0.6;
        g.save();
        g.globalAlpha = fade;
        g.fillStyle = "#a10a10";
        g.beginPath(); g.moveTo(0, y0 - 2); g.quadraticCurveTo(w * 0.5 * wipe, y0 + (y1 - y0) * 0.5 * wipe - 16, w * wipe, y0 + (y1 - y0) * wipe); g.quadraticCurveTo(w * 0.5 * wipe, y0 + (y1 - y0) * 0.5 * wipe + 12, 0, y0 + 3); g.fill();
        for (const r of s.runs) { // it runs down the glass
          const down = easeOut((t - 0.35) * r.speed) * r.long * h, x = r.k * w, y = y0 + (y1 - y0) * r.k;
          if (t < 0.35) break;
          g.beginPath(); g.moveTo(x - r.wide * 0.7, y); g.lineTo(x - r.wide * 0.28, y + down); g.arc(x, y + down, r.wide * 0.62, Math.PI, 0, true); g.lineTo(x + r.wide * 0.7, y); g.fill();
        }
        g.restore();
        s.flash(g, t - 0.24, "#7d0509", 0.4);
      },
    },
  },

  ink: {
    won: {
      back: null, koi: { ring: 1, speed: 1.9 }, hit: 0.7, words: 1.2,
      start(s) { s.flecks = AIR.dust.start(); },
      under() {},
      over(g, s, t, dt) {
        const { w, h } = s, big = Math.hypot(w, h);
        if (t < 1.7) {
          s.wash(g, (c) => { // one blot for each drum beat
            for (const [at, x, y, size, seed] of [[0, 0.3, 0.62, 0.2, 5], [0.35, 0.72, 0.3, 0.27, 8], [0.7, 0.5, 0.5, 1.15, 3]]) {
              if (t > at) blot(c, x * w, y * h, easeOut((t - at) / (at === 0.7 ? 0.95 : 0.5)) * size * big, seed);
            }
          });
        }
        AIR.dust.draw(g, s.flecks, t, dt, w, h);
      },
    },
    lost: {
      back: null, koi: { ring: 0.58, speed: 0.1, faint: true }, hit: 0.2, words: 1.5,
      start(s) { s.runs = Array.from({ length: 26 }, (_, i) => ({ x: (i + 0.5) / 26, late: between(0, 0.5), speed: between(0.75, 1.3) })); },
      under() {},
      over(g, s, t) {
        const { w, h } = s;
        if (t > 2.4) return;
        s.wash(g, (c) => { // ink runs down and covers it
          c.beginPath();
          c.moveTo(0, -10);
          for (const r of s.runs) {
            const y = easeIn((t - r.late * 0.7) / 1.8 * r.speed) * h * 1.35, half = w / 52;
            c.lineTo(r.x * w - half, y * 0.86); c.quadraticCurveTo(r.x * w, y + 40 * Math.min(1, y / 80), r.x * w + half, y * 0.86);
          }
          c.lineTo(w, -10);
          c.fill();
        });
      },
    },
  },

  space: {
    won: {
      back: "space", figure: "space-astronaut", hit: 0.85, words: 1.25,
      start(s) { s.stars = Array.from({ length: 190 }, () => ({ a: between(0, TAU), d: between(0.02, 1), size: between(0.6, 2.2), hue: ["#ffffff", "#a9b6ff", "#ffd9a6", "#9fe0d2"][Math.floor(Math.random() * 4)] })); s.glitter = new Burst(); },
      under(g, s, t, dt) {
        const cx = s.w / 2, cy = s.h / 2, far = Math.hypot(cx, cy), pace = t < 0.85 ? 0.3 + t * 2.4 : 0.02 + 2 * Math.exp(-(t - 0.85) * 2.2);
        for (const p of s.stars) {
          const before = p.d;
          p.d += p.d * pace * dt * 2 + 0.002 * pace;
          if (p.d > 1.1) { p.d = between(0.02, 0.2); continue; }
          const from = Math.max(0, before - pace * 0.05) * far, to = p.d * far;
          g.globalAlpha = clamp01(p.d * 2.4);
          g.strokeStyle = p.hue; g.lineWidth = p.size; g.lineCap = "round";
          g.beginPath(); g.moveTo(cx + Math.cos(p.a) * from, cy + Math.sin(p.a) * from); g.lineTo(cx + Math.cos(p.a) * (to + 0.5), cy + Math.sin(p.a) * (to + 0.5)); g.stroke();
        }
        g.globalAlpha = 1;
      },
      over(g, s, t, dt) {
        const { w, h } = s;
        if (t < 0.85) { // pulled away into one point of light
          const k = easeIn(t / 0.85), size = Math.max(0.001, 1 - k);
          g.save(); g.translate(w / 2, h / 2); g.rotate(k * 1.3); g.scale(size, size); g.translate(-w / 2, -h / 2);
          s.page(g, [[0, 0], [w, 0], [w, h], [0, h]]);
          g.restore();
          return;
        }
        const u = t - 0.85;
        if (!s.struck) { s.struck = true; s.glitter.throw(90, () => { const a = between(0, TAU), v = between(80, 620); return { x: w / 2, y: h / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, size: between(1, 3), hue: ["#fff", "#ffdca8", "#a9b6ff", "#9fe0d2"][Math.floor(Math.random() * 4)] }; }); }
        for (const [late, width, color] of [[0, 20, "#dfe6ff"], [0.16, 6, "#ffcf98"]]) { // the shock wave
          const k = clamp01((u - late) / 1.1);
          if (!k || k === 1) continue;
          g.globalAlpha = (1 - k) ** 1.5; g.strokeStyle = color; g.lineWidth = width * (1 - k) + 1;
          g.beginPath(); g.ellipse(w / 2, h / 2, easeOut(k) * w * 0.75, easeOut(k) * w * 0.3, -0.25, 0, TAU); g.stroke();
        }
        g.globalAlpha = 1;
        s.flash(g, u, "#ffffff", 0.5);
        s.glitter.draw(g, dt, h, 0, (c, p) => { c.globalAlpha = clamp01(1 - p.age / 4) * (0.5 + 0.5 * Math.sin(p.age * 9 + p.turn)); c.fillStyle = p.hue; c.beginPath(); c.arc(0, 0, p.size, 0, TAU); c.fill(); });
        s.glitter.list = s.glitter.list.filter((p) => p.age < 4);
      },
    },
    lost: {
      back: "space", figure: "space-astronaut", hit: 0.95, words: 1.4,
      start(s) { s.noise = Array.from({ length: 30 }, () => Math.random()); },
      under() {},
      over(g, s, t) { // the signal drops out, like an old screen
        const { w, h } = s;
        if (t > 1.15) return;
        g.fillStyle = `rgb(6 7 16 / ${1 - clamp01((t - 0.95) / 0.2)})`;
        g.fillRect(0, 0, w, h);
        const tall = t < 0.55 ? 1 : Math.max(0.004, 1 - easeOut((t - 0.55) / 0.2)), wide = t < 0.76 ? 1 : Math.max(0, 1 - easeOut((t - 0.76) / 0.18));
        if (!wide) return;
        g.save(); g.translate(w / 2, h / 2); g.scale(wide, tall); g.translate(-w / 2, -h / 2);
        const rows = 30, jump = Math.floor(t * 18);
        for (let i = 0; i < rows; i++) {
          const y = i / rows * h, off = Math.sin(s.noise[(i + jump) % rows] * 90) ** 5 * t * 190;
          s.page(g, [[0, y], [w, y], [w, y + h / rows + 1], [0, y + h / rows + 1]], { x: off });
        }
        for (let i = 0; i < 70; i++) { g.fillStyle = `rgb(215 222 255 / ${Math.random() * 0.3 * clamp01(t * 2)})`; g.fillRect(0, Math.random() * h, w, Math.random() * 3); }
        if (t > 0.55) { g.fillStyle = `rgb(225 232 255 / ${clamp01((t - 0.55) / 0.16)})`; g.fillRect(0, 0, w, h); }
        g.restore();
      },
    },
  },

  wallstreet: {
    won: {
      back: "wallstreet", figure: "wallstreet-yacht", hit: 1.3, words: 1.55,
      start(s) { s.notes = new Burst(); s.due = 0; s.rain = AIR.bills.start(); },
      under() {},
      over(g, s, t, dt) { // the opening bell, then the doors open
        const { w, h } = s, open = easeOut((t - 1.3) / 0.95);
        if (open < 1) {
          const ring = t < 1.3 ? Math.sin(t * 48) * 1.6 : 0;
          for (const way of [-1, 1]) {
            const shape = way < 0 ? [[0, 0], [w / 2, 0], [w / 2, h], [0, h]] : [[w / 2, 0], [w, 0], [w, h], [w / 2, h]];
            s.page(g, shape, { x: way * open * w * 0.52 + ring, shade: 0.35 * clamp01(t / 1.3) });
            const edge = w / 2 + way * open * w * 0.52 + ring, brass = g.createLinearGradient(edge, 0, edge + way * 22, 0);
            for (const [at, c] of [[0, "#fff3c4"], [0.25, "#c9973c"], [0.6, "#f2d688"], [1, "#7b561b"]]) brass.addColorStop(at, c);
            g.globalAlpha = clamp01((t - 0.25) / 0.5);
            g.fillStyle = brass;
            g.fillRect(Math.min(edge, edge + way * 22), 0, 22, h);
            g.globalAlpha = 1;
          }
          const light = g.createLinearGradient(w / 2 - 190, 0, w / 2 + 190, 0);
          light.addColorStop(0, "#ffdf8a00"); light.addColorStop(0.5, "#fff0bd"); light.addColorStop(1, "#ffdf8a00");
          g.save(); g.globalCompositeOperation = "lighter"; g.globalAlpha = clamp01((t - 0.5) / 0.8) * 0.75 * (1 - open);
          g.fillStyle = light; g.fillRect(w / 2 - 190, 0, 380, h); g.restore();
        }
        s.flash(g, t - 1.3, "#ffedb4", 0.45);
        if (t > 1.3 && t < 2.3) for (s.due += dt * 90; s.due > 1; s.due--) {
          const left = Math.random() < 0.5;
          s.notes.throw(1, () => ({ x: left ? -20 : w + 20, y: h * between(0.75, 1), vx: (left ? 1 : -1) * between(200, 900) * Math.min(1, w / 1000), vy: between(-1150, -500), size: between(0.35, 0.75) }));
        }
        const note = s.sprite("wallstreet-bill");
        if (note) {
          s.notes.draw(g, dt, h, 620, (c, p) => { if (p.vy > 190) p.vy = 190; c.rotate(p.turn * 0.35); c.scale(1, Math.cos(p.turn * 1.7)); c.drawImage(note, -75 * p.size, -33 * p.size, 150 * p.size, 66 * p.size); });
          if (t > 2.4) AIR.bills.draw(g, s.rain, t, dt, w, h, s);
        }
        s.tape(g, t - 1.55, "#66dd9b", "▲");
      },
    },
    lost: {
      back: "wallstreet", figure: "wallstreet-yacht", hit: 1.28, words: 1.75,
      start() {},
      under() {},
      over(g, s, t) { // four red candles, one for each note, and the last takes the chart with it
        const { w, h } = s, gone = easeIn((t - 1.34) / 0.75);
        if (gone < 1) {
          const jolt = [0, 0.42, 0.84, 1.26].reduce((sum, at) => sum + (t > at ? Math.exp(-(t - at) * 12) * 15 : 0), 0);
          g.save();
          g.translate(between(-jolt, jolt) * 0.5, gone * h * 1.25 + between(-jolt, jolt));
          g.translate(w / 2, h / 2); g.rotate(gone * 0.14); g.translate(-w / 2, -h / 2);
          s.page(g, [[0, 0], [w, 0], [w, h], [0, h]], { shade: clamp01(t / 1.2) * 0.45 });
          [[0, 0.12, 0.05, 0.3], [0.42, 0.34, 0.2, 0.52], [0.84, 0.56, 0.4, 0.74], [1.26, 0.8, 0.1, 1.05]].forEach(([at, x, top, end]) => {
            if (t < at) return;
            const k = easeOut((t - at) / 0.13), wide = w * 0.13, y = top * h, tall = (end - top) * h * k;
            g.fillStyle = "#ff5d4e"; g.fillRect(x * w - 2, y - h * 0.05, 4, tall + h * 0.1);
            g.fillStyle = "#c9281e"; g.fillRect(x * w - wide / 2, y, wide, tall);
            g.fillStyle = "#ff7a6b"; g.fillRect(x * w - wide / 2, y, wide * 0.1, tall);
          });
          g.restore();
        }
        s.tape(g, t - 1.75, "#ff7a6b", "▼");
      },
    },
  },

  anime: {
    won: {
      back: "anime", figure: "anime-friends", hit: 0.66, words: 0.95,
      start(s) { s.petals = new Burst(); s.air = AIR.petals.start(); },
      under(g, s, t) { // rays and printed dots behind them
        const { w, h, figureBox: f } = s, cx = f.x + f.w * 0.5, cy = f.y + f.h * 0.42, far = Math.hypot(w, h), k = easeOut((t - 0.6) / 0.5);
        g.save();
        g.globalAlpha = 0.5 * k; g.fillStyle = "#ff78a9";
        for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + t * 0.07; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far); g.lineTo(cx + Math.cos(a + 0.17) * far, cy + Math.sin(a + 0.17) * far); g.fill(); }
        g.globalAlpha = 0.5 * k; g.fillStyle = "#fff1f6";
        for (let y = 0; y < h * 0.5; y += 20) for (let x = (y / 20 % 2) * 10; x < w; x += 20) { const r = 5.5 * (1 - y / (h * 0.5)); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
        g.restore();
      },
      over(g, s, t, dt) { // cut into comic panels that fly off one by one
        const { w, h } = s, lean = w * 0.09, cuts = [-0.2, 0.34, 0.66, 1.2].map((x) => x * w);
        [0, 1, 2].forEach((i) => {
          const u = easeIn((t - 0.16 - i * 0.16) / 0.42), way = i % 2 ? 1 : -1;
          if (u >= 1) return;
          const shape = [[cuts[i] + lean, 0], [cuts[i + 1] + lean, 0], [cuts[i + 1] - lean, h], [cuts[i] - lean, h]], move = { x: -way * lean * 2 * u, y: way * h * 1.15 * u };
          s.page(g, shape, move);
          g.save(); g.translate(move.x, move.y); g.globalAlpha = clamp01(t / 0.1); g.strokeStyle = "#fff"; g.lineWidth = 12;
          g.beginPath(); shape.forEach(([x, y]) => g.lineTo(x, y)); g.closePath(); g.stroke(); g.strokeStyle = "#17103a"; g.lineWidth = 3; g.stroke(); g.restore();
        });
        if (t < 1.15) { // speed lines
          g.save(); g.globalAlpha = clamp01((1.15 - t) * 3) * clamp01(t * 6) * 0.9; g.fillStyle = "#fff";
          const random = seeded(Math.floor(t * 20) + 1), far = Math.hypot(w, h);
          for (let i = 0; i < 70; i++) { const a = random() * TAU, r = (0.36 + random() * 0.25) * far, b = 0.004 + random() * 0.012; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.lineTo(w / 2 + Math.cos(a - b) * far, h / 2 + Math.sin(a - b) * far); g.lineTo(w / 2 + Math.cos(a + b) * far, h / 2 + Math.sin(a + b) * far); g.fill(); }
          g.restore();
        }
        if (t > 0.66 && !s.struck) { s.struck = true; s.petals.throw(70, () => ({ x: w * 0.5, y: h * 0.75, vx: between(-700, 700) * Math.min(1, w / 900), vy: between(-1000, -300), size: between(6, 13), shade: ["#ffc4d8", "#ff78a9", "#fff1f6", "#8fe9e0", "#ffd66b"][Math.floor(Math.random() * 5)] })); }
        s.petals.draw(g, dt, h, 700, (c, p) => { if (p.vy > 150) p.vy = 150; c.rotate(p.turn); c.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.turn * 1.3))); c.fillStyle = p.shade; c.beginPath(); c.moveTo(0, p.size); c.bezierCurveTo(-p.size, 0, -p.size * 0.6, -p.size, 0, -p.size * 0.6); c.bezierCurveTo(p.size * 0.6, -p.size, p.size, 0, 0, p.size); c.fill(); });
        if (t > 1.6) AIR.petals.draw(g, s.air, t, dt, w, h);
      },
    },
    lost: {
      back: "anime", figure: "anime-friends", hit: 0.57, words: 1.15,
      start(s) { s.rain = Array.from({ length: 110 }, () => ({ x: Math.random(), y: Math.random(), v: between(0.9, 1.7), long: between(14, 34) })); },
      under() {},
      over(g, s, t, dt) { // gloom comes down, the chart slumps, and it starts to rain
        const { w, h } = s, gone = easeIn((t - 0.57) / 0.9);
        if (gone < 1) {
          s.page(g, [[0, 0], [w, 0], [w, h], [0, h]], { y: gone * h * 1.3, turn: gone * 0.2 + clamp01(t / 0.57) * 0.02, about: [0, h], shade: 0.35 * clamp01(t * 2) });
        }
        const random = seeded(4), fade = 1 - clamp01((t - 2) / 1.5) * 0.6;
        g.save(); g.globalAlpha = 0.75 * fade; g.strokeStyle = "#1b1450"; g.lineCap = "round";
        for (let i = 0; i < 46; i++) { const x = (i + random()) / 46 * w, long = (0.14 + random() * 0.3) * h * easeOut(t / 0.5 - i * 0.004); g.lineWidth = 1.5 + random() * 4; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, long); g.stroke(); }
        g.globalAlpha = 0.4 * clamp01((t - 0.9) / 0.8); g.strokeStyle = "#b9d7ff"; g.lineWidth = 1.4;
        for (const p of s.rain) { p.y += p.v * dt; if (p.y > 1.05) { p.y = -0.05; p.x = Math.random(); } g.beginPath(); g.moveTo(p.x * w, p.y * h); g.lineTo(p.x * w - p.long * 0.16, p.y * h + p.long); g.stroke(); }
        g.restore();
      },
    },
  },

  pirate: {
    won: {
      back: "pirate", figure: "pirate-ship", front: "pirate-waves", hit: 0.05, words: 0.85,
      start(s) {
        s.at = [s.w * 0.52, s.h * 0.45];
        s.pieces = shatter(s.w, s.h, ...s.at);
        s.powder = new Smoke("#b8ad98", { rise: 20, size: 130, level: 0.09, life: 1.5 });
        s.coins = new Burst(); s.due = 0;
      },
      under() {},
      over(g, s, t, dt) { // a cannonball comes through the chart, then the treasure
        const { w, h } = s, u = Math.max(0, t - 0.05);
        if (t < 2.2) for (const p of s.pieces) {
          const k = u < 0.09 ? u * 0.5 : 0.045 + (u - 0.09) * (p.near ? 1.7 : 1.45), x = Math.cos(p.mid) * k * w * 0.62 * p.push, y = Math.sin(p.mid) * k * h * 0.5 * p.push + k * k * h * 0.95;
          s.page(g, p.shape, { x, y, turn: k * p.spin, about: [p.cx, p.cy], edge: "#f6ead0" });
        }
        s.flash(g, u, "#fff3d6", 0.3);
        if (t < 0.35) s.powder.blow(dt, 130, () => { const a = between(0, TAU), v = between(60, 620); return { x: s.at[0] + Math.cos(a) * 30, y: s.at[1] + Math.sin(a) * 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v }; });
        s.powder.draw(g, t, dt);
        if (t > 0.45 && t < 2.1) for (s.due += dt * 75; s.due > 1; s.due--) s.coins.throw(1, () => ({ x: w * between(0.25, 0.75), y: h + 20, vx: between(-360, 360) * Math.min(1, w / 900), vy: between(-1.5, -0.95) * Math.min(1100, h * 1.15), size: between(8, 17), spin: between(5, 13) }));
        s.coins.draw(g, dt, h, 1250, coin);
      },
    },
    lost: {
      back: "pirate", figure: "pirate-ship", front: "pirate-waves", hit: 0.5, words: 1.6,
      start(s) { s.bubbles = Array.from({ length: 50 }, () => ({ x: Math.random(), late: between(0.3, 2), size: between(2, 9), v: between(0.25, 0.6) })); },
      under() {},
      over(g, s, t) { // the sea comes up over the chart, and it goes down with the ship
        const { w, h } = s, rise = clamp01(t / 1.25) ** 2 * (3 - 2 * clamp01(t / 1.25)), drop = easeIn((t - 0.35) / 1.5), fall = easeIn((t - 1.6) / 1.1);
        if (fall >= 1) return;
        if (drop < 1) s.page(g, [[0, 0], [w, 0], [w, h], [0, h]], { y: drop * h * 1.1, turn: drop * -0.22, about: [w * 0.7, h], shade: rise * 0.35 });
        const level = h * (1.06 - rise * 1.16) + fall * h * 1.3, wave = (lift, color, pace, size) => {
          g.fillStyle = color;
          g.beginPath(); g.moveTo(0, h + 5);
          for (let x = 0; x <= w + 20; x += 20) g.lineTo(x, level + lift + Math.sin(x * 0.006 * size + t * pace) * 22 + Math.sin(x * 0.015 - t * pace * 1.4) * 8);
          g.lineTo(w, h + 5); g.fill();
        };
        wave(-26, "#7fd3cf77", 3, 1.3); wave(0, "#0c6178a6", 2.3, 1); wave(h * 0.26, "#06465b8c", 1.8, 0.8); wave(h * 0.58, "#04303fa0", 1.5, 0.7);
        g.strokeStyle = "#d8fff7"; g.lineWidth = 1.4;
        for (const b of s.bubbles) { const y = h - (t - b.late) * b.v * h; if (t < b.late || y < level + 30) continue; g.globalAlpha = 0.6; g.beginPath(); g.arc(b.x * w + Math.sin(t * 3 + b.size) * 8, y, b.size, 0, TAU); g.stroke(); }
        g.globalAlpha = 1;
      },
    },
  },
};

class Finish {
  static koi = null; // the painting is kept, because it listens to the window
  static LETTERING = { samurai: "Yuji Boku", ink: "Ma Shan Zheng", space: "Michroma", wallstreet: "Limelight", anime: "Mochiy Pop One", pirate: "Pirata One" };
  // Call when a match starts, so the pictures and lettering are there at once.
  static prepare(theme) {
    document.fonts?.load(`80px "${Finish.LETTERING[theme]}"`, "Passed Try Again").catch(() => {});
    const { won, lost } = FINISHES[theme];
    Finish.pictures = [...new Set([won, lost].flatMap((s) => [s.back, s.figure, s.front]).filter(Boolean))].map((name) => {
      const image = new Image();
      image.src = `art/${name}.webp`;
      image.decode?.().catch(() => {});
      return image;
    });
  }

  // host: the box to fill. result: Won, Lost or Tied. photo: from photograph().
  // content: what to show under the words. calm skips the breaking of the chart.
  constructor(host, { theme = Look.data.theme, result, photo = null, title, content, ready, calm = false }) {
    this.host = host;
    this.theme = theme;
    this.photo = photo;
    this.ready = ready;
    const scene = this.scene = FINISHES[theme][result === "Won" ? "won" : "lost"];
    this.still = calm || !Look.moving || !photo || result === "Tied";
    this.sprites = new Map();
    host.className = `finish ${result.toLowerCase()}`;
    host.dataset.theme = theme;
    host.replaceChildren();
    const image = (name, kind) => (name ? el("img", { class: kind, src: `art/${name}.webp`, alt: "", draggable: false }) : null);
    this.figure = image(scene.figure, "finish-figure");
    this.under = el("canvas"); this.over = el("canvas", { class: "finish-over" });
    const letters = [...title].map((letter, i) => el("span", { style: `--i:${i}` }, letter === " " ? "\u00a0" : letter));
    this.title = el("h1", { tabindex: -1, "aria-label": title }, ...letters.map((l) => { l.setAttribute("aria-hidden", "true"); return l; }));
    if (scene.koi) this.showKoi(scene.koi);
    host.append(...[image(scene.back, "finish-back"), scene.koi ? Finish.koi.canvas : null, this.under, this.figure, image(scene.front, "finish-front"), el("div", { class: "finish-shade" }), el("div", { class: "finish-words" }, this.title, content), this.over].filter(Boolean));
    this.fit();
    this.fitting = new ResizeObserver(() => this.fit());
    this.fitting.observe(host);
    scene.start(this);
    this.t = this.still ? 30 : 0;
    this.marks();
    let last = performance.now();
    const frame = (now) => {
      this.frame = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.t += dt;
      this.draw(dt);
    };
    if (this.still) this.title.focus({ preventScroll: true });
    else this.frame = requestAnimationFrame(frame);
  }

  fit() {
    const w = this.w = this.host.clientWidth, h = this.h = this.host.clientHeight;
    if (!w || !h) return;
    const scale = Math.min(1.5, devicePixelRatio || 1);
    for (const [canvas, k] of [[this.under, 1], [this.over, scale]]) {
      canvas.width = w * k; canvas.height = h * k;
      canvas.getContext("2d").setTransform(k, 0, 0, k, 0, 0);
    }
  }
  // Where the figure stands, so smoke and light can gather round it.
  get figureBox() {
    const f = this.figure;
    return f ? { x: f.offsetLeft, y: f.offsetTop, w: f.offsetWidth, h: f.offsetHeight } : { x: 0, y: 0, w: this.w, h: this.h };
  }
  sprite(name) { return Scene.prototype.sprite.call(this, name); }

  marks() {
    this.host.classList.toggle("hit", this.t >= this.scene.hit);
    if (this.t >= this.scene.words && !this.said) {
      this.said = true;
      this.host.classList.add("said");
      // Long enough to read it, so a key pressed by habit doesn't start a match.
      setTimeout(() => { if (!this.gone) { this.host.classList.add("settled"); this.ready?.(); } }, this.still ? 0 : 900);
    }
  }
  draw(dt) {
    this.marks();
    for (const layer of ["under", "over"]) {
      const g = this[layer].getContext("2d");
      g.clearRect(0, 0, this.w, this.h);
      g.globalAlpha = 1;
      this.scene[layer](g, this, this.t, dt);
    }
    this.clearWords(this.over.getContext("2d"), clamp01((this.t - this.scene.words - 0.2) / 0.7) * 0.9);
    if (this.scene.koi && Finish.koi) Finish.koi.ringDrawn = Math.min(Finish.koi.ringDrawn, this.scene.koi.ring);
  }
  // Thins out whatever is flying about where the words are, so they can be read.
  clearWords(g, amount) {
    if (!amount) return;
    const { w, h } = this, tall = w < 800;
    const edge = tall ? g.createLinearGradient(0, h * 0.36, 0, h * 0.5) : g.createLinearGradient(w * 0.54, 0, w * 0.36, 0);
    edge.addColorStop(0, "#0000"); edge.addColorStop(1, `rgb(0 0 0 / ${amount})`);
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    g.restore();
  }
  // Goes straight to the words.
  skip() { if (!this.said) this.t = Math.max(this.t, this.scene.words); }

  // ---------- Used by the scenes ----------

  // Draws one piece of the chart's picture, moved, turned and darkened.
  page(g, shape, { x = 0, y = 0, turn = 0, about = [0, 0], shade = 0, edge = null } = {}) {
    g.save();
    g.translate(x + about[0], y + about[1]);
    g.rotate(turn);
    g.translate(-about[0], -about[1]);
    g.beginPath();
    for (const [px, py] of shape) g.lineTo(px, py);
    g.closePath();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 2.5; g.stroke(); }
    g.clip();
    g.drawImage(this.photo, 0, 0, this.w, this.h);
    if (shade) { g.fillStyle = `rgb(0 0 0 / ${shade})`; g.fillRect(0, 0, this.w, this.h); }
    g.restore();
  }
  // Draws the chart with parts soaked away by paint().
  wash(g, paint) {
    this.page(g, [[0, 0], [this.w, 0], [this.w, this.h], [0, this.h]]);
    g.save();
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "#000";
    paint(g);
    g.restore();
  }
  flash(g, since, color, long) {
    if (since < 0 || since > long) return;
    g.save();
    g.globalAlpha = 0.85 * (1 - since / long) ** 1.6;
    g.fillStyle = color;
    g.fillRect(0, 0, this.w, this.h);
    g.restore();
  }
  // A strip of ticker tape along the top.
  tape(g, t, color, arrow) {
    if (t < 0) return;
    const { w } = this, text = ["NQ", "SETUP", "LONG GAMMA", "RISK", "EGO", "RATING", "KOI"].map((name) => `${name} ${arrow}`).join("      "), tall = 34;
    g.save();
    g.translate(0, -tall * (1 - easeOut(t / 0.5)));
    g.fillStyle = "#03080de6"; g.fillRect(0, 0, w, tall);
    g.fillStyle = "#e2be66"; g.fillRect(0, tall, w, 1);
    g.font = "600 15px ui-monospace, Menlo, monospace"; g.fillStyle = color; g.textBaseline = "middle";
    const long = g.measureText(`${text}      `).width;
    for (let x = -(t * 70 % long); x < w; x += long) g.fillText(text, x, tall / 2 + 1);
    g.restore();
  }
  showKoi({ ring, speed, faint }) {
    Finish.koi ??= new KoiPainting(document.createElement("canvas"));
    const { koi } = Finish;
    koi.canvas.className = `finish-koi${faint ? " faint" : ""}`;
    Object.assign(koi, { night: true, paused: false, speed, ringDrawn: this.still ? ring : 0, place: innerWidth < 800 ? { x: 0.5, y: 0.33, size: 0.3 } : { x: 0.68, y: 0.5, size: 0.38 } });
    koi.began = performance.now() - 5000;
    koi.resize();
    if (!this.still) setTimeout(() => { if (!this.gone) koi.speed = 0.14; }, 2600);
  }

  destroy() {
    this.gone = true;
    cancelAnimationFrame(this.frame);
    this.fitting.disconnect();
    if (Finish.koi) Finish.koi.paused = true;
    this.host.replaceChildren();
    this.host.className = "";
  }
}

// ---------- DualPoints on the result ----------

// The points just earned, filling the bar towards the next unlock. won is what
// Pass.add() returned. use(tier) is called when a new theme or badge is picked up.
function pointsEarned(won, use) {
  const name = (tier) => (tier.theme ? `${Look.THEMES[tier.theme].label} theme` : `${BADGES[tier.badge].name} badge`);
  const fill = el("i"), gained = el("strong", {}, `+${won.gained} DP`);
  const next = Pass.next;
  const words = el("span", {}, next ? `${next.at - won.to} DP to the ${name(next)}` : "DuelPass complete");
  const box = el("div", { class: "earned" }, el("p", {}, gained, words), el("div", { class: "pass-bar" }, fill));
  for (const tier of won.unlocked) {
    const button = el("button", { type: "button", class: "link-button", onclick: () => { button.replaceWith(use(tier)); } }, tier.theme ? "Use it" : "Wear it");
    box.append(el("p", { class: "unlocked" }, el("strong", {}, `Unlocked: ${name(tier)}`), " ", button));
  }
  fill.style.width = `${Pass.progress(won.from) * 100}%`;
  return { box, run() {
    const end = Pass.progress(won.to) * 100;
    if (!won.unlocked.length) { fill.style.width = `${end}%`; return; }
    // Fill it to the top first, then start on the next one.
    fill.style.width = "100%";
    setTimeout(() => {
      box.classList.add("new");
      if (!next) return;
      fill.style.transition = "none"; fill.style.width = "0%";
      void fill.offsetWidth;
      fill.style.transition = ""; fill.style.width = `${end}%`;
    }, 900);
  } };
}
