// The ink painting: two koi that swim as a yin-yang inside a brushed circle.
//
// Each fish follows the centre line of one half of a yin-yang. That line is
// part of an ellipse, and the fish is as wide as the gap to the outer circle,
// so together the two bodies make the symbol.
class KoiPainting {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.paused = false;
    this.night = false;     // false: ink on paper. true: gold and pearl on black lacquer.
    this.turn = 0.35;       // how far the pair has swum round
    this.speed = 0.16;      // turns slowly; goes up during the entrance
    this.ringDrawn = 0;     // 0 to 1 while the circle is being brushed
    this.place = { x: 0.5, y: 0.5, size: 0.33 };
    this.ripples = [];
    this.pointer = { x: 0, y: 0 };
    const random = this.random = seeded(11);
    this.bristles = Array.from({ length: 74 }, () => ({
      side: random() * 2.1 - 1.05, from: random() * 0.35, to: 0.55 + random() * 0.45,
      shade: random(), width: 0.5 + random() * 1.6, wander: random() * 6,
    }));
    this.ring = Array.from({ length: 64 }, (_, i) => ({
      at: (i / 63) * 2 - 1, start: random() * 0.05, end: 0.8 + random() * 0.2,
      shade: 0.25 + random() * 0.75, width: 0.6 + random() * 2.2, wobble: random() * 6,
    }));
    this.drops = Array.from({ length: 16 }, () => ({ angle: random() * 6.28, far: 1.16 + random() * 0.5, size: random() ** 3 * 0.03 + 0.003 }));
    this.last = performance.now();
    this.began = this.last;
    addEventListener("resize", () => this.resize());
    addEventListener("pointermove", (e) => this.stir(e));
    this.resize();
    const frame = (now) => { if (!this.paused) this.step(now); requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
  }

  resize() {
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = this.w * ratio;
    this.canvas.height = this.h * ratio;
    this.ratio = ratio;
  }

  // Moving the mouse leaves rings on the water.
  stir(event) {
    const moved = Math.hypot(event.clientX - this.pointer.x, event.clientY - this.pointer.y);
    if (this.calm || moved < 90) return;
    this.pointer = { x: event.clientX, y: event.clientY };
    this.ripple(event.clientX, event.clientY, 0.5);
  }
  ripple(x, y, strength = 1) {
    this.ripples.push({ x, y, age: 0, strength });
    if (this.ripples.length > 12) this.ripples.shift();
  }

  get ink() { return this.night ? [216, 178, 110] : [20, 17, 15]; }
  get paper() { return this.night ? [13, 11, 10] : [233, 225, 208]; }

  step(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time = (now - this.began) / 1000;
    if (!this.calm) this.turn -= this.speed * dt;
    this.ringDrawn = this.calm ? 1 : Math.min(1, this.ringDrawn + dt / 1.9);
    const { ctx } = this;
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 2.4);
    for (const r of this.ripples) this.drawRipple(r);

    const radius = Math.min(this.w * (this.w < 700 ? 1.25 : 1), this.h) * this.place.size;
    ctx.translate(this.w * this.place.x, this.h * this.place.y);
    this.drawRing(radius * 1.17);
    // The fish arrive once the circle is mostly painted.
    const arrive = this.calm ? 1 : ease(Math.min(1, Math.max(0, (this.time - 0.7) / 1.8)));
    if (arrive > 0) {
      for (const [dark, half] of [[false, Math.PI], [true, 0]]) {
        ctx.save();
        ctx.rotate(this.turn + half + (1 - arrive) * 1.6);
        ctx.globalAlpha = arrive;
        this.drawFish(radius, dark, half);
        ctx.restore();
      }
    }
  }

  drawRipple({ x, y, age, strength }) {
    const { ctx } = this;
    for (let i = 0; i < 2; i++) {
      const r = (age - i * 0.25) * 70;
      if (r <= 0) continue;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.92, 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(this.ink, Math.max(0, 0.28 * strength * (1 - age / 2.4)));
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  drawRing(radius) {
    const { ctx } = this;
    ctx.save();
    ctx.rotate(2.2);
    ctx.lineCap = "round";
    const full = Math.PI * 2 * 0.965;
    for (const hair of this.ring) {
      const to = Math.min(hair.end, this.ringDrawn) * full;
      const from = hair.start * full;
      if (to <= from) continue;
      // The brush starts fat and loses ink as it goes round.
      ctx.beginPath();
      const parts = Math.ceil((to - from) * 9);
      for (let i = 0; i <= parts; i++) {
        const a = from + ((to - from) * i) / parts;
        const thick = radius * (0.062 - 0.03 * (a / full)) * (1 + 0.15 * Math.sin(a * 3 + hair.wobble));
        const r = radius + hair.at * thick + Math.sin(a * 2 + 1) * radius * 0.012;
        ctx[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.strokeStyle = rgba(this.ink, hair.shade * 0.85);
      ctx.lineWidth = hair.width * radius / 190;
      ctx.stroke();
    }
    ctx.fillStyle = rgba(this.ink, 0.8);
    for (const drop of this.drops) {
      if (this.ringDrawn < (drop.angle / 6.28)) continue;
      ctx.beginPath();
      ctx.arc(Math.cos(drop.angle) * radius * drop.far, Math.sin(drop.angle) * radius * drop.far, drop.size * radius, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  // Points from nose to tail, each with a sideways direction and a half-width.
  spine(R, phase) {
    const list = [];
    const swim = this.calm ? 0 : this.time * (1.7 + this.speed * 3);
    const nose = 0.43 * R;
    const add = (x, y, tx, ty, width, s) => {
      const length = Math.hypot(tx, ty);
      const nx = -ty / length, ny = tx / length;
      const sway = Math.sin(swim + phase - s * 5) * R * 0.055 * s * s;
      list.push({ x: x + nx * sway, y: y + ny * sway, nx, ny, w: width, s });
    };
    for (let i = 0; i < 16; i++) {
      const d = nose * Math.cos((i / 16) * Math.PI / 2); // points bunch up at the nose to keep it round
      const width = 0.42 * R * Math.sqrt(Math.max(0, 1 - (d / nose) ** 1.9));
      add(-d, -R / 2 + (d * d * 0.42) / R, 1, (-2 * d * 0.42) / R, width, (i / 16) * 0.2);
    }
    for (let i = 0; i <= 34; i++) {
      const a = (i / 34) * Math.PI * 0.93;
      const x = 0.7071 * R * Math.sin(a), y = R / 4 - 0.75 * R * Math.cos(a);
      const room = R - Math.hypot(x, y);
      add(x, y, 0.7071 * Math.cos(a), 0.75 * Math.sin(a), Math.max(room * 0.84, R * 0.018), 0.2 + (i / 34) * 0.8);
    }
    return list;
  }

  drawFish(R, dark, phase) {
    const { ctx } = this;
    const body = this.spine(R, phase);
    const ink = [20, 17, 15], gold = [216, 178, 110], paper = this.night ? [240, 229, 206] : [247, 242, 230];
    const fill = dark ? (this.night ? [24, 19, 15] : ink) : paper;
    const other = dark ? (this.night ? gold : paper) : (this.night ? [120, 84, 32] : ink);
    const edge = this.night ? gold : ink;
    const at = (s) => body[Math.min(body.length - 1, Math.round(s * (body.length - 1)))];
    const unit = R / 200;
    const fine = this.night ? 1.9 : 1; // gold leaf catches more light than ink
    ctx.lineCap = ctx.lineJoin = "round";

    this.drawTail(body, R, fill, edge, phase);
    const flap = this.calm ? 0.2 : Math.sin(this.time * 1.9 + phase) * 0.22;
    for (const side of [1, -1]) {
      for (const [root, length, open] of [[at(0.33), 0.33, 1.02 + flap * side * 0.6 + flap * 0.5], [at(0.6), 0.17, 0.75 + flap * 0.5]]) {
        // Fins that point at the middle stay small and solid, because the
        // site's name is written across there.
        const inner = Math.hypot(root.x + side * root.nx * root.w, root.y + side * root.ny * root.w) < Math.hypot(root.x, root.y);
        this.drawFin(root, side, length * R * (inner ? 0.45 : 1), open, R, fill, edge, inner);
      }
    }

    // Body
    ctx.beginPath();
    body.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p.x + p.nx * p.w, p.y + p.ny * p.w));
    for (let i = body.length - 1; i >= 0; i--) { const p = body[i]; ctx.lineTo(p.x - p.nx * p.w, p.y - p.ny * p.w); }
    ctx.closePath();
    ctx.fillStyle = rgba(fill, 1);
    ctx.fill();
    ctx.save();
    ctx.clip();

    // Scales, like rows of small brush marks
    ctx.lineWidth = unit * 0.9;
    for (let i = 18; i < body.length - 5; i++) {
      const p = body[i], rows = Math.max(1, Math.round(p.w / (unit * 15)));
      for (let r = -rows; r <= rows; r++) {
        const across = ((r + (i % 2) * 0.5) / rows) * p.w * 0.92;
        const angle = Math.atan2(p.ny, p.nx) - Math.PI / 2;
        ctx.beginPath();
        ctx.arc(p.x + p.nx * across, p.y + p.ny * across, unit * 9, angle - 1.15, angle + 1.15);
        ctx.strokeStyle = rgba(other, 0.2 * fine * (1 - p.s * 0.5) * Math.min(1, (i - 17) / 6));
        ctx.stroke();
      }
    }
    ctx.restore();

    // Dry brush hairs running along the body
    for (const hair of this.bristles) {
      const rim = Math.abs(hair.side) > 0.86;
      const a = Math.floor(hair.from * body.length), b = Math.ceil(hair.to * body.length);
      ctx.beginPath();
      for (let i = a; i < b; i++) {
        const p = body[i];
        const off = hair.side * p.w + Math.sin(i * 0.7 + hair.wander) * unit * 0.9;
        ctx[i > a ? "lineTo" : "moveTo"](p.x + p.nx * off, p.y + p.ny * off);
      }
      ctx.strokeStyle = rim ? rgba(edge, 0.35 + hair.shade * 0.6) : rgba(other, fine * hair.shade * (dark ? 0.13 : 0.16));
      ctx.lineWidth = hair.width * unit * (rim ? 1.5 : 1);
      ctx.stroke();
    }
    // A firm outline keeps the pale fish readable
    for (const side of [1, -1]) {
      ctx.beginPath();
      body.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](p.x + side * p.nx * p.w, p.y + side * p.ny * p.w));
      ctx.strokeStyle = rgba(edge, dark && !this.night ? 1 : 0.9);
      ctx.lineWidth = unit * 2.6;
      ctx.stroke();
    }

    // Back fin
    ctx.strokeStyle = rgba(other, 0.55 * fine);
    for (let i = 25; i < 39; i++) {
      const p = body[i], q = body[i + 2];
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(q.x, q.y, q.x + q.nx * unit * 7, q.y + q.ny * unit * 7);
      ctx.lineWidth = unit * 1.7;
      ctx.stroke();
    }

    // The dot of the opposite side, worn on the head like a tancho koi
    const head = body[17];
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * Math.PI * 2, r = R * 0.108 * (1 + 0.05 * Math.sin(a * 5 + phase) + 0.04 * Math.sin(a * 9));
      ctx[i ? "lineTo" : "moveTo"](head.x + Math.cos(a) * r, head.y + Math.sin(a) * r);
    }
    ctx.fillStyle = rgba(other, 1);
    ctx.fill();

    // Eyes and whiskers
    for (const side of [1, -1]) {
      const eye = body[7];
      ctx.beginPath();
      ctx.arc(eye.x + side * eye.nx * eye.w * 0.74, eye.y + side * eye.ny * eye.w * 0.74, unit * 4.6, 0, 7);
      ctx.fillStyle = rgba(other, 0.95);
      ctx.fill();
      const lip = body[3];
      const x = lip.x + side * lip.nx * lip.w, y = lip.y + side * lip.ny * lip.w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x - unit * 16, y + side * lip.ny * unit * 10, x - unit * 20, y + side * lip.ny * unit * (26 + flap * 20));
      ctx.strokeStyle = rgba(edge, 0.85);
      ctx.lineWidth = unit * 1.7;
      ctx.stroke();
    }
  }

  // A fan of soft strokes. angle is how far it opens away from the body.
  drawFin(root, side, length, angle, R, fill, edge, solid) {
    const { ctx } = this;
    const dir = Math.atan2(-root.nx, root.ny); // along the body, towards the tail
    const x = root.x + side * root.nx * root.w * 0.86, y = root.y + side * root.ny * root.w * 0.86;
    const ribs = 11, tips = [];
    for (let i = 0; i < ribs; i++) {
      const k = i / (ribs - 1);
      const a = dir + side * (angle * (0.35 + k * 0.85));
      const reach = length * (0.62 + 0.42 * Math.sin(k * Math.PI * 0.85 + 0.35));
      tips.push({ x: x + Math.cos(a) * reach, y: y + Math.sin(a) * reach, mx: x + Math.cos(a - side * 0.24) * reach * 0.55, my: y + Math.sin(a - side * 0.24) * reach * 0.55 });
    }
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (const t of tips) ctx.lineTo(t.x, t.y);
    ctx.closePath();
    ctx.fillStyle = rgba(fill, solid ? 1 : this.night ? 0.3 : 0.5);
    ctx.fill();
    tips.forEach((t, i) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(t.mx, t.my, t.x, t.y);
      ctx.strokeStyle = rgba(edge, (i % (ribs - 1) ? 0.42 : 0.85) * (this.night ? 0.85 : 1));
      ctx.lineWidth = (R / 200) * (i % (ribs - 1) ? 1.3 : 2.4);
      ctx.stroke();
    });
  }

  drawTail(body, R, fill, edge, phase) {
    const { ctx } = this;
    const root = body[body.length - 4], before = body[body.length - 8];
    const dir = Math.atan2(root.y - before.y, root.x - before.x);
    const wave = this.calm ? 0 : Math.sin(this.time * 1.7 + phase - 5) * 0.2;
    for (let i = 0; i < 17; i++) {
      const k = (i / 16) * 2 - 1;
      const a = dir + k * 0.62 + wave;
      const reach = R * (0.33 + 0.16 * Math.abs(k)) * (1 - 0.1 * ((i * 7) % 3));
      ctx.beginPath();
      ctx.moveTo(root.x, root.y);
      ctx.quadraticCurveTo(
        root.x + Math.cos(dir + k * 0.25) * reach * 0.6, root.y + Math.sin(dir + k * 0.25) * reach * 0.6,
        root.x + Math.cos(a + 0.18) * reach, root.y + Math.sin(a + 0.18) * reach);
      ctx.strokeStyle = rgba(i % 2 ? fill : edge, i % 2 ? 0.9 : 0.6);
      ctx.lineWidth = (R / 200) * (i % 2 ? 6 : 1.8);
      ctx.stroke();
    }
  }
}

// Ink spilling out from a point until it covers the screen. Calls back when
// it has, then the spill can be cleared with .clear().
function spillInk(canvas, x, y, color, seconds, done) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width = innerWidth, h = canvas.height = innerHeight;
  canvas.hidden = false;
  canvas.style.opacity = 1;
  canvas.style.transition = "none";
  const reach = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) * 1.25;
  const random = seeded(Math.round(x * 7 + y * 13) + 1);
  const waves = Array.from({ length: 6 }, (_, i) => ({ n: 2 + i * 2, size: 0.09 / (1 + i * 0.7), shift: random() * 6.28 }));
  // Fingers of ink run ahead of the pool, and drops break off their tips.
  const fingers = Array.from({ length: 30 }, () => ({ a: random() * 6.28, long: 0.06 + random() ** 2 * 0.34, thin: 0.018 + random() * 0.04 }));
  const drops = Array.from({ length: 46 }, () => {
    const finger = fingers[Math.floor(random() * fingers.length)];
    return { a: finger.a + (random() - 0.5) * 0.09, far: 1.06 + finger.long * 1.1 + random() * 0.3, size: 0.003 + random() ** 3 * 0.022 };
  });
  const edge = (a, t) => {
    let out = waves.reduce((sum, v) => sum + Math.sin(a * v.n + v.shift + t) * v.size, 1);
    for (const f of fingers) {
      const off = Math.abs(Math.atan2(Math.sin(a - f.a), Math.cos(a - f.a))) / f.thin;
      if (off < 5) out += f.long / (1 + off * off * off);
    }
    return out;
  };
  const pool = (r, t) => {
    ctx.beginPath();
    for (let i = 0; i <= 900; i++) {
      const a = (i / 900) * Math.PI * 2, far = r * edge(a, t);
      ctx[i ? "lineTo" : "moveTo"](x + Math.cos(a) * far, y + Math.sin(a) * far);
    }
    ctx.fill();
  };
  const began = performance.now();
  ctx.fillStyle = color;
  const frame = (now) => {
    const t = Math.max(0, Math.min(1, (now - began) / (seconds * 1000)));
    const r = reach * (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2);
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = 0.16; // the wet edge soaking into the paper
    pool(r * 1.07, t + 0.4);
    pool(r * 1.03, t + 0.2);
    ctx.globalAlpha = 1;
    pool(r, t);
    for (const drop of drops) {
      const far = r * drop.far * edge(drop.a, t) ** 0.3, size = reach * drop.size * Math.min(1, t * 3);
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(drop.a) * far, y + Math.sin(drop.a) * far, size * 1.5, size, drop.a, 0, 7);
      ctx.fill();
    }
    if (t < 1) { requestAnimationFrame(frame); return; }
    ctx.fillRect(0, 0, w, h);
    done();
  };
  requestAnimationFrame(frame);
}

function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}
const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;
const ease = (t) => 1 - (1 - t) ** 3;
