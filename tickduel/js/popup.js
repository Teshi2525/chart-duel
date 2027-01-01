import { h } from './dom.js';

let open = null;
export function closePopup() { open?.el.remove(); open?.anchor.setAttribute('aria-expanded', 'false'); open = null; }

/** A small menu next to a button. Opening the same one again closes it. */
export function popup(anchor, content, side = 'below') {
  const same = open?.anchor === anchor;
  closePopup();
  if (same) return;
  const el = h('div', { class: 'pop' }, content);
  (anchor.closest('dialog') ?? document.body).append(el);
  const a = anchor.getBoundingClientRect(), w = el.offsetWidth, t = el.offsetHeight;
  const x = side === 'right' ? a.right + 6 : a.left, y = side === 'right' ? a.top : a.bottom + 6;
  el.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  el.style.top = `${Math.max(8, y + t > innerHeight - 8 ? (side === 'right' ? innerHeight - t - 8 : a.top - t - 6) : y)}px`;
  anchor.setAttribute('aria-expanded', 'true');
  open = { el, anchor };
}
addEventListener('pointerdown', (e) => { if (open && !open.el.contains(e.target) && !open.anchor.contains(e.target)) closePopup(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { const a = open.anchor; closePopup(); a.focus(); e.stopImmediatePropagation(); } }, true);
addEventListener('hashchange', closePopup);

export const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 28 28'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', d); s.append(p); return s; };

const SHADES = [
  '#ffffff #d1d4dc #b2b5be #9598a1 #787b86 #5d606b #434651 #2a2e39 #131722 #000000',
  '#f23645 #ff9800 #ffeb3b #4caf50 #089981 #00bcd4 #2962ff #673ab7 #9c27b0 #e91e63',
  '#faa1a4 #ffcc80 #fff59d #a5d6a7 #70ccbd #80deea #90bff9 #b39ddb #ce93d8 #f48fb1',
  '#f7525f #ffa726 #ffee58 #66bb6a #22ab94 #26c6da #3179f5 #7e57c2 #ab47bc #ec407a',
  '#b22833 #f57c00 #fbc02d #388e3c #056656 #0097a7 #1848cc #512da8 #7b1fa2 #c2185b',
  '#801922 #e65100 #f57f17 #1b5e20 #00332a #006064 #0c3299 #311b92 #4a148c #880e4f',
].join(' ').split(' ');

/** A colour button. `alpha` adds an opacity slider. */
export function swatch(label, value, onPick, alpha = true) {
  let v = value;
  const face = h('i');
  const btn = h('button', { type: 'button', class: 'swatch-btn', 'aria-label': label, title: label, 'aria-expanded': 'false', onclick: () => popup(btn, picker()) }, face);
  const show = () => { face.style.background = v || 'transparent'; btn.classList.toggle('auto', !v); };
  const set = (c) => { v = c; show(); onPick(c); };
  const picker = () => {
    const base = () => (v || '#2962ff').slice(0, 7), alphaNow = () => (v.length > 7 ? parseInt(v.slice(7), 16) / 255 : 1);
    const put = (rgb, a) => set(a >= 1 ? rgb : rgb + Math.round(a * 255).toString(16).padStart(2, '0'));
    const hex = h('input', { type: 'color', value: base(), 'aria-label': 'Any colour', oninput: () => put(hex.value, alphaNow()) });
    const fade = h('input', { type: 'range', min: 0, max: 100, value: Math.round(alphaNow() * 100), 'aria-label': 'Opacity', oninput: () => { put(base(), fade.value / 100); pct.textContent = `${fade.value}%`; } });
    const pct = h('span', { class: 'num' }, `${fade.value}%`);
    return h('div', { class: 'picker' },
      h('div', { class: 'shades' }, SHADES.map((c) => h('button', { type: 'button', style: `background:${c}`, 'aria-label': c, onclick: () => { put(c, alpha ? alphaNow() : 1); hex.value = c; } }))),
      h('label', { class: 'pick-row' }, 'Any colour', hex), alpha && h('label', { class: 'pick-row' }, 'Opacity', fade, pct));
  };
  show();
  return btn;
}

// ---------- right-click menus ----------
let menus = [];
export function closeMenu(level = 0) { for (const m of menus.splice(level)) m.remove(); }

/** A right-click menu. Items: '-' for a line, or { label, key, icon, on, off, fn, sub }. `on` shows a tick. */
export function contextMenu(x, y, items, level = 0, from = null) {
  closeMenu(level);
  if (!level) closePopup();
  const list = items.filter(Boolean);
  const el = h('div', { class: 'pop menu ctx', role: 'menu', tabindex: -1, oncontextmenu: (e) => e.preventDefault() }, list.map((i) => {
    if (i === '-') return h('hr');
    const b = h('button', { type: 'button', role: i.on === undefined ? 'menuitem' : 'menuitemcheckbox', disabled: i.off, 'aria-checked': i.on === undefined ? null : String(!!i.on), 'aria-haspopup': i.sub ? 'true' : null },
      h('span', { class: 'ctx-i' }, i.on ? '✓' : i.icon ? svg(i.icon) : ''), h('span', { class: 'ctx-t' }, i.label), i.key && h('kbd', {}, i.key), i.sub && h('span', { class: 'ctx-more' }, '›'));
    const deeper = () => { const r = b.getBoundingClientRect(); contextMenu(r.right - 2, r.top - 7, i.sub, level + 1, b); };
    b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse') return; b.focus({ preventScroll: true }); if (i.sub) deeper(); else closeMenu(level + 1); });
    b.addEventListener('click', () => { if (i.sub) { deeper(); menus[level + 1]?.querySelector('button')?.focus(); } else { closeMenu(); i.fn(); } });
    return b;
  }));
  document.body.append(el);
  const w = el.offsetWidth, t = el.offsetHeight, left = from && x + w > innerWidth - 8 ? from.getBoundingClientRect().left - w + 2 : Math.min(x, innerWidth - w - 8);
  el.style.left = `${Math.max(8, left)}px`;
  el.style.top = `${Math.max(8, Math.min(y, innerHeight - t - 8))}px`;
  menus[level] = el;
  if (!level) el.focus({ preventScroll: true });
  el.addEventListener('keydown', (e) => {
    const bs = [...el.querySelectorAll('button:not(:disabled)')], at = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') bs[(at + 1) % bs.length].focus();
    else if (e.key === 'ArrowUp') bs[at < 1 ? bs.length - 1 : at - 1].focus();
    else if (e.key === 'ArrowRight' && document.activeElement.getAttribute('aria-haspopup')) document.activeElement.click();
    else if (e.key === 'ArrowLeft' && level) { closeMenu(level); from.focus(); } else return;
    e.preventDefault(); e.stopPropagation();
  });
}
addEventListener('pointerdown', (e) => { if (menus.length && !menus.some((m) => m.contains(e.target))) closeMenu(); }, true);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menus.length) { closeMenu(); e.stopImmediatePropagation(); } }, true);
addEventListener('hashchange', () => closeMenu());
addEventListener('blur', () => closeMenu());
