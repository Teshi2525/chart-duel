// The painted backgrounds: a back layer, a figure that drifts in front of it,
// and small things in the air. Used behind the menu, the pages and the chart.

const TAU = Math.PI * 2;
const between = (a, b) => a + Math.random() * (b - a);

// Things in the air. Positions run from 0 to 1 across the box, and "s" is the
// size of the picture on screen compared with the original painting.
const AIR = {
  // Falls from one edge and comes back in at the other.
  fall(p, dt, t, sway) {
    p.x += (p.vx + Math.sin(t * p.beat + p.phase) * sway) * dt;
    p.y += p.vy * dt;
    p.turn += p.spin * dt;
    if (p.y > 1.08 || p.x < -0.12 || p.x > 1.12) { p.y = -0.08; p.x = between(-0.05, 1.1); }
  },
  make: (count, make) => Array.from({ length: count }, () => ({ x: Math.random(), y: Math.random(), phase: between(0, TAU), beat: between(0.5, 1.3), turn: between(0, TAU), ...make() })),

  dust: {
    start: () => AIR.make(46, () => ({ vx: between(-0.006, 0.006), vy: between(-0.012, -0.003), size: between(0.6, 2.1) })),
    draw(g, list, t, dt, w, h) {
      for (const p of list) {
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.y < -0.02) { p.y = 1.02; p.x = Math.random(); }
        g.globalAlpha = 0.15 + 0.55 * Math.max(0, Math.sin(t * p.beat + p.phase));
        g.fillStyle = "#f0cf8e";
        g.beginPath(); g.arc(p.x * w, p.y * h, p.size, 0, TAU); g.fill();
      }
    },
  },

  space: {
    start: () => ({ stars: AIR.make(34, () => ({ size: between(0.8, 2.2) })), smoke: [], next: 0, shot: 6 }),
    draw(g, air, t, dt, w, h, stage) {
      for (const p of air.stars) {
        g.globalAlpha = 0.75 * Math.max(0, Math.sin(t * p.beat * 1.2 + p.phase)) ** 3;
        g.fillStyle = "#eaf0ff";
        g.beginPath(); g.arc(p.x * w, p.y * h * 0.8, p.size, 0, TAU); g.fill();
      }
      // Smoke from the cigarette, curling as it climbs.
      const tip = stage.point(SCENES.space.tip);
      air.next -= dt;
      if (air.next <= 0 && tip) { air.next = 0.16; air.smoke.push({ x: tip.x, y: tip.y, age: 0, phase: between(-0.5, 0.5) }); }
      for (const p of air.smoke) {
        p.age += dt;
        const k = p.age / 7, size = (7 + 62 * k) * stage.s * 1.5;
        p.y -= 46 * stage.s * dt * (1.3 - k * 0.7);
        p.x += Math.sin(p.age * 1.5 + p.phase + t * 0.35) * 24 * stage.s * dt * (0.4 + k * 2);
        g.globalAlpha = 0.17 * Math.min(1, p.age * 3) * (1 - k) ** 1.4;
        g.drawImage(puff(), p.x - size, p.y - size, size * 2, size * 2);
      }
      air.smoke = air.smoke.filter((p) => p.age < 7);
      // A shooting star now and then.
      air.shot -= dt;
      if (air.shot < 0) {
        const k = -air.shot / 0.9, x = (air.at ??= between(0.1, 0.6)) * w + k * w * 0.28, y = h * 0.08 + k * h * 0.16;
        const tail = g.createLinearGradient(x, y, x - w * 0.12, y - h * 0.07);
        tail.addColorStop(0, "#ffffff"); tail.addColorStop(1, "#ffffff00");
        g.globalAlpha = Math.sin(Math.min(1, k) * Math.PI);
        g.strokeStyle = tail; g.lineWidth = 1.8;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x - w * 0.12, y - h * 0.07); g.stroke();
        if (k >= 1) { air.shot = between(9, 20); air.at = null; }
      }
    },
  },

  leaves: {
    start: () => AIR.make(26, () => ({ vx: between(-0.09, -0.035), vy: between(0.035, 0.085), spin: between(-1.3, 1.3), size: between(5, 13), shade: ["#c81e1e", "#e2412a", "#8f1016", "#d96a2c"][Math.floor(Math.random() * 4)] })),
    draw(g, list, t, dt, w, h) {
      for (const p of list) {
        AIR.fall(p, dt, t, 0.05);
        g.save();
        g.translate(p.x * w, p.y * h);
        g.rotate(p.turn);
        g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * p.beat * 1.6 + p.phase)));
        g.globalAlpha = 0.9;
        g.fillStyle = p.shade;
        g.beginPath(); // a maple leaf: five points with notches between them
        for (let i = 0; i < 10; i++) {
          const a = -Math.PI / 2 + (i - 4.5) * 0.53, r = p.size * (i % 2 ? [1, 1.25, 1.45, 1.25, 1][(i - 1) / 2] : 0.5);
          g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        g.closePath(); g.fill();
        g.fillRect(-0.7, 0, 1.4, p.size * 1.1);
        g.restore();
      }
    },
  },

  bills: {
    start: () => AIR.make(20, () => ({ vx: between(-0.03, 0.03), vy: between(0.045, 0.1), spin: between(-0.5, 0.5), size: between(0.3, 0.62) })),
    draw(g, list, t, dt, w, h, stage) {
      const note = stage.sprite("wallstreet-bill");
      if (!note) return;
      for (const p of list) {
        AIR.fall(p, dt, t, 0.07);
        g.save();
        g.translate(p.x * w, p.y * h);
        g.rotate(p.turn * 0.6 + Math.sin(t * p.beat + p.phase) * 0.4);
        g.transform(1, Math.sin(t * p.beat * 1.4 + p.phase) * 0.22, 0, Math.cos(t * p.beat * 2 + p.phase), 0, 0);
        g.globalAlpha = 0.95;
        g.drawImage(note, -75 * p.size, -33 * p.size, 150 * p.size, 66 * p.size);
        g.restore();
      }
    },
  },

  petals: {
    start: () => AIR.make(30, () => ({ vx: between(-0.06, -0.02), vy: between(0.03, 0.07), spin: between(-1, 1), size: between(4, 9), shade: ["#ffc4d8", "#ff9fc0", "#ffe3ec"][Math.floor(Math.random() * 3)] })),
    draw(g, list, t, dt, w, h) {
      for (const p of list) {
        AIR.fall(p, dt, t, 0.05);
        g.save();
        g.translate(p.x * w, p.y * h);
        g.rotate(p.turn);
        g.scale(1, 0.4 + 0.6 * Math.abs(Math.cos(t * p.beat * 1.5 + p.phase)));
        g.globalAlpha = 0.9;
        g.fillStyle = p.shade;
        g.beginPath(); // a petal with a nick in its tip
        g.moveTo(0, p.size);
        g.bezierCurveTo(-p.size * 1.1, p.size * 0.2, -p.size * 0.7, -p.size, -p.size * 0.15, -p.size);
        g.lineTo(0, -p.size * 0.7); g.lineTo(p.size * 0.15, -p.size);
        g.bezierCurveTo(p.size * 0.7, -p.size, p.size * 1.1, p.size * 0.2, 0, p.size);
        g.fill();
        g.restore();
      }
    },
  },

  gulls: {
    start: () => AIR.make(7, () => ({ y: between(0.06, 0.36), vx: between(0.012, 0.028), size: between(7, 15) })),
    draw(g, list, t, dt, w, h) {
      g.strokeStyle = "#fffdf6"; g.lineCap = "round"; g.lineJoin = "round";
      for (const p of list) {
        p.x += p.vx * dt;
        if (p.x > 1.06) { p.x = -0.06; p.y = between(0.06, 0.36); }
        const x = p.x * w, y = (p.y + Math.sin(t * 0.5 + p.phase) * 0.012) * h, s = p.size;
        const glide = Math.sin(t * 0.3 + p.phase) > 0.2 ? 0.25 : 1, flap = Math.sin(t * 7 * p.beat + p.phase) * 0.55 * glide + 0.15;
        g.globalAlpha = 0.95; g.lineWidth = s * 0.19;
        g.beginPath();
        g.moveTo(x - s, y - s * flap * 0.7);
        g.quadraticCurveTo(x - s * 0.5, y - s * (0.3 + flap * 0.6), x, y);
        g.quadraticCurveTo(x + s * 0.5, y - s * (0.3 + flap * 0.6), x + s, y - s * flap * 0.7);
        g.stroke();
      }
    },
  },
};
let puffImage = null;
function puff() {
  if (puffImage) return puffImage;
  puffImage = document.createElement("canvas");
  puffImage.width = puffImage.height = 64;
  const g = puffImage.getContext("2d"), soft = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  soft.addColorStop(0, "#dfe6ff"); soft.addColorStop(0.5, "#dfe6ff66"); soft.addColorStop(1, "#dfe6ff00");
  g.fillStyle = soft;
  g.fillRect(0, 0, 64, 64);
  return puffImage;
}

// Sizes and places are out of 100, across a painting 2400 wide and 1500 high.
// "focus" is the spot to keep in view when the box is narrow.
const SCENES = {
  ink: { focus: 50, air: AIR.dust, parts: [] },
  space: { focus: 64, air: AIR.space, parts: [{ art: "space-astronaut", left: 40, top: 15, width: 45, ratio: 1100 / 822, move: "float" }] },
  samurai: { focus: 60, air: AIR.leaves, parts: [{ art: "samurai-figure", left: 37.5, top: 7.5, width: 50, ratio: 950 / 1114, move: "breathe" }] },
  wallstreet: { focus: 42, air: AIR.bills, parts: [{ art: "wallstreet-yacht", left: 27.5, top: 35, width: 70, ratio: 1600 / 734, move: "moor" }] },
  anime: { focus: 62, air: AIR.petals, parts: [{ art: "anime-friends", left: 40, top: 21.8, width: 50, ratio: 1250 / 1231, move: "breathe" }] },
  pirate: { focus: 68, air: AIR.gulls, parts: [{ art: "pirate-ship", left: 42, top: 7, width: 51, ratio: 1300 / 1257, move: "sail" }, { art: "pirate-waves", left: -3, top: 74, width: 106, ratio: 2000 / 350, move: "swell" }] },
  picture: { focus: 50, parts: [] },
};

class Scene {
  // host is the box to fill. dim darkens the scene by the amount in Settings.
  constructor(host, { dim = false, still = false } = {}) {
    this.host = host;
    this.still = still;
    this.node = document.createElement("div");
    this.node.className = `scene${dim ? " dimmed" : ""}`;
    this.node.setAttribute("aria-hidden", "true");
    host.prepend(this.node);
    this.id = null;
    this.sprites = new Map();
    this.fit = new ResizeObserver(() => this.resize());
    this.fit.observe(host);
  }

  // Shows a scene, or nothing for null.
  show(id) {
    const moving = Look.moving && !this.still;
    if (id === "picture" && !Look.picture()) id = "space";
    this.node.style.setProperty("--dim", Look.data.dim / 100);
    const same = id === this.id && moving === this.moving && id !== "picture";
    if (same) return;
    this.id = id;
    this.moving = moving;
    cancelAnimationFrame(this.frame);
    this.air = null;
    this.node.hidden = !id;
    this.node.classList.toggle("moving", moving);
    this.node.replaceChildren();
    if (!id) return;
    const scene = SCENES[id];
    this.stage = document.createElement("div");
    this.stage.className = "scene-stage";
    const layer = (src, kind, part) => {
      const image = new Image();
      image.className = kind;
      image.alt = "";
      image.draggable = false;
      image.decoding = "async";
      image.src = src;
      if (part) Object.assign(image.style, { left: `${part.left}%`, top: `${part.top}%`, width: `${part.width}%` });
      this.stage.append(image);
      return image;
    };
    layer(id === "picture" ? Look.picture() : `art/${id}.webp`, `scene-back${id === "picture" ? " own" : ""}`);
    this.parts = scene.parts.map((part) => layer(`art/${part.art}.webp`, `scene-part ${part.move}`, part));
    this.node.append(this.stage);
    this.resize();
    if (moving && scene.air) {
      this.canvas = document.createElement("canvas");
      this.node.append(this.canvas);
      this.air = scene.air.start();
      this.resize();
      let last = performance.now();
      const draw = (now) => {
        this.frame = requestAnimationFrame(draw);
        if (!this.w || this.paused) { last = now; return; }
        const dt = Math.min(0.05, (now - last) / 1000), g = this.canvas.getContext("2d");
        last = now;
        g.clearRect(0, 0, this.w, this.h);
        scene.air.draw(g, this.air, now / 1000, dt, this.w, this.h, this);
        g.globalAlpha = 1;
      };
      this.frame = requestAnimationFrame(draw);
    }
  }

  // Covers the box, keeping the focus as near the same place as it can.
  resize() {
    if (!this.id) return;
    const w = this.w = this.host.clientWidth, h = this.h = this.host.clientHeight;
    if (!w || !h) return;
    const s = this.s = Math.max(w / 2400, h / 1500), width = 2400 * s, height = 1500 * s;
    const focus = SCENES[this.id].focus / 100;
    const aim = w < 2400 * s * 0.6 ? 0.5 : focus;
    this.left = Math.min(0, Math.max(w - width, w * aim - width * focus));
    this.top = (h - height) * 0.6;
    Object.assign(this.stage.style, { width: `${width}px`, height: `${height}px`, left: `${this.left}px`, top: `${this.top}px` });
    if (this.canvas) { this.canvas.width = w; this.canvas.height = h; }
  }

  // Where a spot on a moving part is now, measured inside the box. The spot is
  // given as a part's number and a place on it, out of 1.
  point(spot) {
    const part = this.parts[spot.part];
    if (!part?.complete || !part.offsetWidth) return null;
    const m = new DOMMatrix(getComputedStyle(part).transform);
    const x = (spot.x - 0.5) * part.offsetWidth, y = (spot.y - 0.5) * part.offsetHeight;
    return {
      x: this.left + part.offsetLeft + part.offsetWidth / 2 + m.a * x + m.c * y + m.e,
      y: this.top + part.offsetTop + part.offsetHeight / 2 + m.b * x + m.d * y + m.f,
    };
  }
  sprite(name) {
    if (!this.sprites.has(name)) {
      const image = new Image();
      image.src = `art/${name}.webp`;
      this.sprites.set(name, image);
    }
    const image = this.sprites.get(name);
    return image.complete && image.naturalWidth ? image : null;
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.fit.disconnect();
    this.node.remove();
  }
}
// The lit end of the cigarette, on the astronaut.
SCENES.space.tip = { part: 0, x: 0.822, y: 0.224 };

// Every inner page has the theme's picture far behind it, standing still.
const pageScene = document.getElementById("page-scene");
let pagePicture = null;
function showPageScene() {
  if (!pageScene) return;
  pagePicture ??= new Scene(pageScene, { still: true });
  pagePicture.show(Look.data.theme === "ink" ? null : Look.data.theme);
}
showPageScene();
