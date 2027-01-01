import { $, h, money, pnlText, tone, lengthText, clock, toast } from './dom.js';
import { S, HOME, fmtPrice } from './state.js';
import { say } from './net.js';
import { drawRace } from './chart.js';
import { Chart } from './tvchart.js';

export const COLORS = ['#dcff3c', '#a67bff', '#ff9d4d', '#4db8ff', '#ff6fc8', '#f5f2ff'];
const root = $('#watch');
let want = null, m = null, ui = null, chart = null;

/** Asks the server for a match. Called again after a reconnect. */
export function enterWatch(id) {
  if (want !== id) { clear(); root.replaceChildren(h('p', { class: 'empty' }, 'Loading the match…')); }
  want = id;
  if (!m?.over) say({ t: 'watch', id });
}
export function exitWatch() {
  if (want) say({ t: 'unwatch' });
  clear();
}
function clear() { chart?.destroy(); want = null; m = null; ui = null; chart = null; }

export function onWatch(msg) {
  if (msg.id !== want) return;
  const symbol = chart?.symbol ?? HOME;
  m = { ...msg, endsAt: performance.now() + msg.left, goAt: performance.now() + msg.goIn, pnls: msg.players.map((p) => p.pnl) };
  build(symbol);
}

export function onWatchGone({ id }) {
  if (id !== want) return;
  toast('That match has finished.');
  location.hash = '#/games';
}

export function onWatchState(s) {
  if (s.id !== m?.id || m.over) return;
  Object.assign(m, { live: s.live, endsAt: performance.now() + s.left, pnls: s.pnls });
  if (s.samples > m.players[0].curve.length) m.players.forEach((p, i) => p.curve.push(s.pnls[i]));
  for (const f of s.feed) addTrade(f);
  paintScores();
}

export function onWatchResult(r) {
  if (r.id !== m?.id) return;
  m.over = true;
  m.pnls = r.players.map((p) => p.pnl);
  m.trades = r.players.map((p) => p.trades);
  m.places = r.players.map((p) => p.place);
  m.paid = r.players.map((p) => p.payout);
  m.players.forEach((p, i) => p.curve.push(m.pnls[i]));
  const won = m.players.filter((_, i) => r.players[i].won).map((p) => p.name);
  ui.status.textContent = r.cup ? (r.cup.final ? `${won[0]} wins the cup and ${money(Math.max(...m.paid))}` : `${won[0]} goes through to the ${r.cup.next.toLowerCase()}`) : r.refunded ? 'Nobody traded, so every stake went back.' : r.split ? `${won.join(' and ')} split the pot` : `${won[0]} wins ${money(Math.max(...m.paid))}`;
  ui.status.className = 'wstatus done';
  ui.time.textContent = 'Final';
  paintScores();
}

function build(symbol) {
  ui = { tabs: {}, rows: [] };
  const price = h('div', { role: 'group', 'aria-label': 'Price chart' });
  chart?.destroy();
  root.replaceChildren(
    h('div', { class: 'whead' },
      h('div', {}, h('a', { class: 'link', href: '#/games' }, 'All games'), h('h1', {}, m.players.length === 2 ? m.players.map((p) => p.name).join(' vs ') : `${m.players.length} player match`),
        h('p', { class: 'mute' }, m.cup ? [h('a', { class: 'link', href: `#/cups/${m.cup.id}` }, `${money(m.cup.entry)} cup`), `, ${m.cup.label.toLowerCase()}, ${lengthText(m.minutes)}`] : `${money(m.stake)} stake each, ${lengthText(m.minutes)}, winner gets ${money(m.prize)}`)),
      h('div', { class: 'timer' }, ui.time = h('b', {}), ui.status = h('span', { class: 'wstatus', role: 'status' }))),
    h('div', { class: 'wgrid' },
      h('div', { class: 'wmain' },
        h('div', { class: 'board' }, h('h2', {}, 'P&L race'), ui.race = h('canvas', { class: 'race', role: 'img', 'aria-label': 'P&L of each player so far' })),
        h('div', { class: 'board' },
          h('div', { class: 'tabs' }, Object.keys(S.inst).map((s) => (ui.tabs[s] = h('button', { title: `${S.inst[s].name}, 1 contract is ${S.inst[s].unit}`, onclick: () => pick(s) }, h('span', {}, s), h('span', { class: 'num px' }))))), price)),
      h('div', { class: 'wside' },
        h('div', { class: 'panel' }, h('h2', {}, 'Standings'), ui.table = h('div', { class: 'stand' })),
        h('div', { class: 'panel' }, h('h2', {}, 'Trades'), h('p', { class: 'mute note' }, `Shown ${S.rules.watchDelayMs / 1000} seconds late, so nobody can tip off a player.`), ui.feed = h('ol', { class: 'feed' })))));
  chart = new Chart(price);
  const feed = m.feed;
  m.feed = [];
  ui.feed.append(h('li', { class: 'empty' }, 'No trades to show yet.'));
  for (const f of feed) addTrade(f);
  pick(symbol);
  paintScores();
}

function pick(s) {
  chart.show(s);
  for (const [k, b] of Object.entries(ui.tabs)) b.setAttribute('aria-pressed', String(k === s));
  paintWatch();
}

function addTrade(f) {
  if (!m.feed.length) ui.feed.replaceChildren();
  m.feed.push(f);
  chart.fills.push({ ...f, color: COLORS[f.who] });
  const pos = f.pos ? `now ${f.pos > 0 ? 'long' : 'short'} ${Math.abs(f.pos)}` : 'now flat';
  ui.feed.prepend(h('li', {}, h('span', { class: 'swatch', style: `background:${COLORS[f.who]}` }),
    h('div', {}, h('b', {}, m.players[f.who].name), h('small', {}, pos)),
    h('div', {}, h('b', { class: f.side > 0 ? 'up' : 'down' }, `${f.side > 0 ? 'Bought' : 'Sold'} ${f.qty} ${f.symbol}`), h('small', { class: 'num' }, fmtPrice(f.symbol, f.fill)))));
  while (ui.feed.children.length > 40) ui.feed.lastChild.remove();
}

function paintScores() {
  const rank = m.players.map((p, i) => ({ p, i })).sort((a, b) => (m.places ? m.places[a.i] - m.places[b.i] : m.pnls[b.i] - m.pnls[a.i]));
  ui.table.replaceChildren(...rank.map(({ p, i }, n) => h('p', { class: n === 0 ? 'first' : '' },
    h('span', { class: 'num mute' }, m.places?.[i] ?? n + 1), h('span', { class: 'swatch', style: `background:${COLORS[i]}` }),
    h('span', {}, h('b', {}, p.name), m.over && h('small', {}, `${m.trades[i]} ${m.trades[i] === 1 ? 'trade' : 'trades'}${m.paid[i] ? `, paid ${money(m.paid[i])}` : ''}`)),
    h('span', { class: `num ${tone(m.pnls[i])}` }, pnlText(m.pnls[i])))));
}

export function paintWatch() {
  if (!ui) return;
  for (const [s, b] of Object.entries(ui.tabs)) b.lastChild.textContent = fmtPrice(s, S.prices[s]);
}

export function watchFrame() {
  if (!ui) return;
  if (!m.over) {
    const text = m.live ? clock(m.endsAt - performance.now()) : clock(m.goAt - performance.now());
    if (ui.time.textContent !== text) ui.time.textContent = text;
    const status = m.live ? 'left' : 'until the bell';
    if (ui.status.textContent !== status) ui.status.textContent = status;
  }
  drawRace(ui.race, m.players.map((p, i) => ({ curve: m.over ? p.curve : [...p.curve, m.pnls[i]] })), COLORS, m.over ? 1 : Math.min(150, m.minutes * 120) + 1);
  chart.draw();
}
