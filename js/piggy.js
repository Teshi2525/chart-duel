// The piggy bank: a glass pig with loose coins inside that fall, knock
// together and settle. Press it to shake it, or drag it to tip it over.
class Piggy {
  // The coins roll around inside this oval.
  static BELLY = { x: 158, y: 142, a: 104, b: 73 };

  constructor(host) {
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    host.innerHTML = `
      <button type="button" class="piggy">
        <svg viewBox="0 0 330 262" aria-hidden="true">
          <defs>
            <radialGradient id="pig-glass" cx=".36" cy=".22" r=".95"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".55" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity=".13"/></radialGradient>
            <radialGradient id="pig-coin" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#ffe9b0"/><stop offset=".5" stop-color="#d9a441"/><stop offset="1" stop-color="#94661f"/></radialGradient>
          </defs>
          <g class="pig-back">
            <path d="M48 132c-22 2-32-16-20-26 9-7 19 1 14 10-5 8-20 3-24-8"/>
            <path d="M92 204l-6 42 30 2 6-28M206 220l8 28 30-4-8-40"/>
          </g>
          <path class="pig-shade" d="M46 140c0-52 50-86 112-86 30 0 54 7 72 20 12-14 24-20 38-22-3 16-4 28-2 42 12 10 20 22 24 36 14 1 20 8 20 26s-6 26-20 27c-14 26-52 46-112 46C96 229 46 194 46 140z"/>
          <path class="pig-glass" d="M46 140c0-52 50-86 112-86 30 0 54 7 72 20 12-14 24-20 38-22-3 16-4 28-2 42 12 10 20 22 24 36 14 1 20 8 20 26s-6 26-20 27c-14 26-52 46-112 46C96 229 46 194 46 140z"/>
          <g class="coins"></g>
          <g class="pig-front">
            <path d="M46 140c0-52 50-86 112-86 30 0 54 7 72 20 12-14 24-20 38-22-3 16-4 28-2 42 12 10 20 22 24 36 14 1 20 8 20 26s-6 26-20 27c-14 26-52 46-112 46C96 229 46 194 46 140z"/>
            <path d="M126 60c20-6 42-6 62-1" class="slot"/>
            <path d="M288 134c-6 14-6 32 0 46M299 148v8M300 164v6"/>
            <path d="M252 112c3-4 8-4 11 0"/>
            <path d="M74 112c8-18 24-30 42-35" class="shine"/>
          </g>
          <text x="158" y="160" text-anchor="middle"></text>
        </svg>
      </button>`;
    this.button = host.firstElementChild;
    this.group = host.querySelector(".coins");
    this.label = host.querySelector("text");
    this.coins = [];
    this.tip = 0;
    this.waiting = 0;
    this.lastClink = 0;
    this.listen();
    this.set(Wallet.read().balance, true);
  }

  static countFor(balance) { return balance <= 0 ? 0 : Math.min(46, Math.max(1, Math.round(Math.log10(balance / 12 + 1) * 13))); }

  set(balance, settled = false) {
    const text = money(Math.round(balance));
    this.label.textContent = text;
    this.label.style.fontSize = `${Math.min(50, 290 / text.length)}px`;
    this.button.setAttribute("aria-label", `Piggy bank. Your demo balance is ${text}. Press to shake it.`);
    const want = Piggy.countFor(balance);
    while (this.coins.length > want) this.coins.pop().node.remove();
    if (settled) {
      while (this.coins.length < want) this.add((Math.random() - 0.5) * 150, (Math.random() - 0.5) * 80);
      for (let i = 0; i < 260; i++) this.move(1 / 60, true);
      this.place();
    } else this.waiting = Math.max(0, want - this.coins.length);
    this.run();
  }

  // Drops extra coins through the slot, even when the pile barely grows.
  pour(balance, extra = 5) {
    this.set(balance);
    const room = Math.min(extra, this.coins.length);
    while (this.waiting < room) {
      this.waiting++;
      this.coins.shift().node.remove();
    }
    this.run();
  }

  add(x, y) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const r = 9 + Math.random() * 3;
    // Old coins with a square hole.
    node.innerHTML = `<circle r="${r}"/><rect x="${-r * 0.28}" y="${-r * 0.28}" width="${r * 0.56}" height="${r * 0.56}"/>`;
    this.group.append(node);
    this.coins.push({ node, r, x, y, vx: (Math.random() - 0.5) * 60, vy: 0, turn: Math.random() * 360, spin: 0 });
  }

  listen() {
    let from = null, moved = 0;
    const { button } = this;
    button.addEventListener("pointerdown", (e) => { from = e.clientX; moved = 0; button.setPointerCapture(e.pointerId); });
    button.addEventListener("pointermove", (e) => {
      if (from === null) return;
      moved = Math.max(moved, Math.abs(e.clientX - from));
      if (moved > 5) this.tilt(Math.max(-62, Math.min(62, (e.clientX - from) * 0.5)));
    });
    const release = () => { from = null; this.tilt(0); };
    button.addEventListener("pointerup", release);
    button.addEventListener("pointercancel", release);
    button.addEventListener("click", () => { if (moved <= 5) this.shake(); moved = 0; });
  }
  tilt(degrees) {
    this.tip = degrees;
    this.button.style.transform = `rotate(${degrees}deg)`;
    this.run();
  }
  shake() {
    for (const coin of this.coins) {
      coin.vx += (Math.random() - 0.5) * 420;
      coin.vy -= 180 + Math.random() * 330;
      coin.spin += (Math.random() - 0.5) * 900;
    }
    this.button.classList.remove("hop");
    void this.button.offsetWidth; // restarts the hop animation
    this.button.classList.add("hop");
    for (let i = 0; i < 4; i++) setTimeout(() => Sound.coin(0.8), i * 70);
    this.run();
  }

  run() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.quiet = 0;
    const frame = (now) => {
      if (!this.button.isConnected) { this.running = false; return; }
      const dt = Math.min(0.033, (now - this.last) / 1000);
      this.last = now;
      if (this.waiting && (!this.nextDrop || now > this.nextDrop)) {
        this.waiting--;
        this.nextDrop = now + 110;
        this.add((Math.random() - 0.5) * 20, -Piggy.BELLY.b + 14);
      }
      for (let i = 0; i < 2; i++) this.move(dt / 2);
      this.place();
      const busy = this.waiting || this.tip || this.coins.some((c) => Math.hypot(c.vx, c.vy) > 14);
      this.quiet = busy ? 0 : this.quiet + dt;
      if (this.quiet > 0.6 || this.calm) { this.running = false; return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  move(dt, silent = false) {
    const { a, b } = Piggy.BELLY, { coins } = this;
    const lean = (this.tip * Math.PI) / 180;
    const gx = Math.sin(lean) * 900, gy = Math.cos(lean) * 900;
    let knock = 0;
    for (const c of coins) {
      c.vx = (c.vx + gx * dt) * 0.995;
      c.vy = (c.vy + gy * dt) * 0.995;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.turn += c.spin * dt;
      c.spin *= 0.985;
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < coins.length; i++) {
        for (let j = i + 1; j < coins.length; j++) {
          const p = coins[i], q = coins[j];
          const dx = q.x - p.x, dy = q.y - p.y, gap = p.r + q.r;
          const far = Math.hypot(dx, dy) || 0.01;
          if (far >= gap) continue;
          const nx = dx / far, ny = dy / far, push = (gap - far) / 2;
          p.x -= nx * push; p.y -= ny * push;
          q.x += nx * push; q.y += ny * push;
          const speed = (p.vx - q.vx) * nx + (p.vy - q.vy) * ny;
          if (speed > 0) {
            knock = Math.max(knock, speed);
            const hit = speed * 0.56;
            p.vx -= hit * nx; p.vy -= hit * ny;
            q.vx += hit * nx; q.vy += hit * ny;
          }
        }
      }
      for (const c of coins) {
        const ra = a - c.r, rb = b - c.r;
        const out = (c.x / ra) ** 2 + (c.y / rb) ** 2;
        if (out <= 1) continue;
        const k = 1 / Math.sqrt(out);
        c.x *= k;
        c.y *= k;
        let nx = c.x / ra ** 2, ny = c.y / rb ** 2;
        const size = Math.hypot(nx, ny);
        nx /= size; ny /= size;
        const speed = c.vx * nx + c.vy * ny;
        if (speed > 0) {
          knock = Math.max(knock, speed);
          c.vx -= 1.25 * speed * nx; c.vy -= 1.25 * speed * ny;
          const slide = c.vx * -ny + c.vy * nx;
          c.vx -= slide * -ny * 0.03; c.vy -= slide * nx * 0.03;
          c.spin = slide * 3;
        }
      }
    }
    if (!silent && knock > 150 && performance.now() - this.lastClink > 55) {
      this.lastClink = performance.now();
      if (Sound.ctx) Sound.coin(Math.min(1, knock / 600));
    }
  }

  place() {
    const { x, y } = Piggy.BELLY;
    for (const c of this.coins) c.node.setAttribute("transform", `translate(${(x + c.x).toFixed(1)} ${(y + c.y).toFixed(1)}) rotate(${c.turn.toFixed(0)})`);
  }
}
