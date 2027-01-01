import { $, h, fit } from './dom.js';

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let parts = [], running = false, last = 0;

function loop(now) {
  const dt = Math.min(0.04, (now - last) / 1000);
  last = now;
  const { ctx, h: H } = fit($('#fx'));
  parts = parts.filter((p) => (p.life -= dt) > 0 && p.y < H + 60);
  for (const p of parts) {
    p.vy += p.g * dt; p.vx *= 1 - 0.6 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
    ctx.save();
    ctx.globalAlpha = Math.min(1, p.life * 2);
    ctx.translate(p.x, p.y);
    ctx.fillStyle = p.color;
    ctx.rotate(p.a);
    ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
    ctx.restore();
  }
  if (parts.length) requestAnimationFrame(loop);
  else { running = false; fit($('#fx')); }
}
function add(list) {
  if (calm) return;
  parts.push(...list);
  if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); }
}
const rnd = (a, b) => a + Math.random() * (b - a);

export function burst(el, color, count = 26) {
  const r = el.getBoundingClientRect();
  add(Array.from({ length: count }, () => {
    const a = rnd(0, 6.28), v = rnd(90, 380);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: 700, a, va: rnd(-9, 9), r: rnd(1.5, 3), life: rnd(0.4, 0.9), color };
  }));
}
export function confetti() {
  for (const x of [0, innerWidth]) for (let wave = 0; wave < 3; wave++) setTimeout(() => add(Array.from({ length: 36 }, () => ({
    x, y: innerHeight * 0.75, vx: (x ? -1 : 1) * rnd(150, 900), vy: rnd(-1100, -350), g: 900, a: 0, va: rnd(-12, 12), r: rnd(3, 6), life: 3,
    color: ['#dcff3c', '#a67bff', '#2ee6a6', '#ffffff'][Math.floor(Math.random() * 4)],
  }))), wave * 300);
}
export function shake(el) {
  if (calm) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}
function temporary(el, ms) { document.body.append(el); setTimeout(() => el.remove(), ms); }
export function fly(el, text, cls = '') {
  const r = el.getBoundingClientRect();
  temporary(h('div', { class: `fly ${cls}`, style: `left:${r.left + r.width / 2}px;top:${r.top}px` }, text), 1300);
}
export function callout(text, cls = '') {
  document.querySelectorAll('.callout').forEach((x) => x.remove());
  temporary(h('div', { class: `callout ${cls}` }, text), 1100);
}
export function countUp(el, to, format) {
  if (calm) { el.textContent = format(to); return; }
  const t0 = performance.now();
  (function step(now) {
    const k = Math.min(1, Math.max(0, (now - t0) / 1300));
    el.textContent = format(Math.round((to * (1 - (1 - k) ** 3)) / 100) * 100);
    if (k < 1) requestAnimationFrame(step); else el.textContent = format(to);
  })(t0);
}
