export const $ = (sel, root = document) => root.querySelector(sel);

/** Builds an element. Text always goes in as text, never as HTML. */
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x !== null && x !== undefined && x !== false));
  return el;
}

export function money(cents, { sign = false, cents: show = false } = {}) {
  const digits = show || cents % 100 ? 2 : 0;
  const text = '$' + (Math.abs(cents) / 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return (cents < 0 ? '−' : sign && cents > 0 ? '+' : '') + text;
}
export const pnlText = (c) => money(c, { sign: true });
export const tone = (c) => (c > 0 ? 'up' : c < 0 ? 'down' : '');

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  const d = Math.floor(s / 86400), hr = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  if (d) return `${d}d ${p(hr)}:${p(m)}:${p(s % 60)}`;
  return hr ? `${hr}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`;
}

/** A match length in minutes, as text: "30 sec", "5 min". */
export const lengthText = (m) => (m < 1 ? `${Math.round(m * 60)} sec` : `${m} min`);

/** Stakes offered as one-tap buttons. Any whole dollar amount can still be typed. */
export const QUICK_STAKES = [10, 50, 100, 500, 1000, 5000, 10000, 50000];

let toastTimer;
export function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 3800);
}

/** Sizes a canvas for the screen and returns its context and CSS size. */
export function fit(canvas) {
  const r = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, hh = canvas.clientHeight;
  if (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(hh * r)) {
    canvas.width = Math.round(w * r);
    canvas.height = Math.round(hh * r);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(r, 0, 0, r, 0, 0);
  ctx.clearRect(0, 0, w, hh);
  return { ctx, w, h: hh };
}
