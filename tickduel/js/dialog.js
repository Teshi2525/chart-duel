import { h } from './dom.js';
import { closePopup } from './popup.js';

let cur = null;
/** Ok keeps the changes, cancel puts everything back. Clicking outside counts as Ok, like on TradingView. */
export function closeDialog(ok = true) {
  if (!cur) return;
  const c = cur;
  if (ok && c.el.contains(document.activeElement)) document.activeElement.blur(); // lets a half-typed number count
  cur = null;
  closePopup();
  c.el.remove();
  (ok ? c.onOk : c.onCancel)?.();
}

/** A settings window you can drag. Changes show on the chart straight away. */
export function openDialog({ title, tabs, start, side = false, footer, onOk, onCancel }) {
  closeDialog();
  let tab = tabs[start] ? start : Object.keys(tabs)[0];
  const body = h('div', { class: 'set-body' });
  const names = Object.keys(tabs);
  const nav = h('div', { class: 'set-tabs', role: 'tablist' }, names.map((t) => h('button', { type: 'button', role: 'tab', onclick: () => { tab = t; redraw(); body.scrollTop = 0; } }, t)));
  const redraw = () => {
    body.replaceChildren(...tabs[tab](redraw).flat().filter(Boolean));
    for (const b of nav.children) b.setAttribute('aria-selected', String(b.textContent === tab));
  };
  const top = h('div', { class: 'set-head' }, h('b', {}, title), h('button', { type: 'button', class: 'tv-btn', 'aria-label': 'Close', onclick: () => closeDialog(!onCancel) }, '×'));
  const el = h('div', { class: `tvd${side ? ' wide' : ''}`, role: 'dialog', 'aria-label': title, tabindex: -1 }, top,
    h('div', { class: 'tvd-mid' }, names.length > 1 && nav, body),
    h('div', { class: 'tvd-foot' }, footer?.(redraw), h('span', { class: 'tv-gap' }), onCancel && h('button', { type: 'button', class: 'tvd-b', onclick: () => closeDialog(false) }, 'Cancel'), h('button', { type: 'button', class: 'tvd-b ok', onclick: () => closeDialog() }, onCancel ? 'Ok' : 'Close')));
  document.body.append(el);
  redraw();
  const put = (x, y) => { el.style.left = `${Math.max(0, Math.min(x, innerWidth - el.offsetWidth))}px`; el.style.top = `${Math.max(0, Math.min(y, innerHeight - 60))}px`; };
  put((innerWidth - el.offsetWidth) / 2, (innerHeight - el.offsetHeight) / 2);
  top.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top, move = (m) => put(m.clientX - dx, m.clientY - dy);
    top.setPointerCapture(e.pointerId);
    top.addEventListener('pointermove', move);
    top.addEventListener('lostpointercapture', () => top.removeEventListener('pointermove', move), { once: true });
  });
  cur = { el, onOk, onCancel };
  el.focus({ preventScroll: true });
}
addEventListener('pointerdown', (e) => { if (cur && !cur.el.contains(e.target) && !e.target.closest?.('.pop')) closeDialog(); }, true);
addEventListener('keydown', (e) => {
  if (!cur || !(cur.el.contains(e.target) || e.target === document.body)) return;
  if (e.key === 'Escape') { e.stopImmediatePropagation(); closeDialog(!cur.onCancel); } else if (e.key === 'Enter' && !e.target.closest?.('button, select, [data-enter]')) { e.preventDefault(); closeDialog(); }
}, true);
addEventListener('hashchange', () => closeDialog());
