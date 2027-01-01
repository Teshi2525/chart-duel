import { $, h } from './dom.js';
import { S, HOME, fmtPrice } from './state.js';
import { Chart } from './tvchart.js';

/** The chart page: set up your chart here and every match uses it. */
let chart = null, tabs = {};

export function enterStudio() {
  if (chart || !S.inst || !S.candles[HOME]) return;
  const host = h('div');
  tabs = {};
  $('#chart').replaceChildren(
    h('div', { class: 'studio-head' }, h('h1', {}, 'Your chart'), h('p', { class: 'mute' }, 'Right-click anything to change it (press and hold on a phone), or double-click to open its settings. Your matches and the ones you watch use the same chart.')),
    h('div', { class: 'board' }, h('div', { class: 'tabs' }, Object.keys(S.inst).map((s) => (tabs[s] = h('button', { title: `${S.inst[s].name}, 1 contract is ${S.inst[s].unit}`, onclick: () => pick(s) }, h('span', {}, s), h('span', { class: 'num px' }))))), host));
  chart = new Chart(host);
  pick(HOME);
}
export function exitStudio() { chart?.destroy(); chart = null; }

function pick(s) {
  chart.show(s);
  for (const [k, b] of Object.entries(tabs)) b.setAttribute('aria-pressed', String(k === s));
  paintStudio();
}
export function paintStudio() { if (chart) for (const [s, b] of Object.entries(tabs)) b.lastChild.textContent = fmtPrice(s, S.prices[s]); }
export function studioFrame() { chart?.draw(); }
