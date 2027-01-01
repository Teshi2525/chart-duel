import { $, h, money, pnlText, tone, lengthText, clock } from './dom.js';
import { S, serverNow } from './state.js';
import { OPEN, sizeName, prizeOf, joinMatch, giveUpSeat, tickOpens } from './lobby.js';
import { play } from './sound.js';
import { LOCAL } from './net.js';
import { onlineLink } from './account.js';

const STAKES = { 1: ['$10 to $100', 10_00, 100_00], 2: ['$101 to $1,000', 101_00, 1000_00], 3: ['$1,001 to $10,000', 1001_00, 10_000_00], 4: ['Over $10,000', 10_001_00, Infinity] };
const SORTS = { high: 'Highest stake', low: 'Lowest stake', soon: 'Soonest', full: 'Most players' };
const F = { show: 'all', stake: '', size: '', minutes: '', start: '', sort: 'high' };
const cards = new Map(); // match id -> live card
let ui, shownOpen = '';

const filtered = () => F.stake || F.size || F.minutes || F.start;
const fits = (g, size) => (!F.size || size === Number(F.size)) && (!F.minutes || g.minutes === Number(F.minutes)) && (!F.start || g.start === F.start)
  && (!F.stake || (g.stake >= STAKES[F.stake][1] && g.stake <= STAKES[F.stake][2]));
const order = (soon) => (a, b) => ({ high: b.stake - a.stake, low: a.stake - b.stake, soon: soon(a) - soon(b), full: b.players.length - a.players.length })[F.sort] || b.stake - a.stake;

function build() {
  const pick = (k, label, opts) => {
    const el = h('select', { onchange: () => { F[k] = el.value; renderGames(); } }, opts.map(([v, t]) => h('option', { value: v }, t)));
    el.value = F[k];
    return h('label', {}, label, el);
  };
  ui = {};
  const tab = (k, label) => h('button', { 'aria-pressed': String(F.show === k), 'data-show': k, onclick: () => { F.show = k; play('chip'); renderGames(); } }, label, ' ', ui[`n_${k}`] = h('span', { class: 'num' }));
  $('#games').replaceChildren(
    h('div', { class: 'games-head' },
      h('div', {}, h('h1', {}, 'All games'), ui.sum = h('p', { class: 'mute' }), LOCAL ? h('p', { class: 'mute' }, 'You only see yourself and bots here, because this version runs in your browser. ', onlineLink('Play real people on the full site')) : ui.names = h('p', { class: 'online' })),
      h('a', { class: 'btn volt', href: '#/' }, 'Create a match')),
    h('div', { class: 'filters' },
      h('div', { class: 'seg show', role: 'group', 'aria-label': 'Show' }, tab('all', 'All'), tab('open', 'Open'), tab('live', 'Live')),
      pick('stake', 'Stake', [['', 'Any stake'], ...Object.entries(STAKES).map(([k, [t]]) => [k, t])]),
      pick('size', 'Players', [['', 'Any size'], ...S.rules.sizes.map((n) => [n, sizeName(n)])]),
      pick('minutes', 'Length', [['', 'Any length'], ...S.rules.minutes.map((m) => [m, lengthText(m)])]),
      pick('start', 'Starts', [['', 'Any start'], ...S.rules.starts.map((s) => [s, s === 'now' ? 'When full' : `${OPEN[s]} open`])]),
      pick('sort', 'Sort by', Object.entries(SORTS))),
    ui.openBox = h('section', {}, h('h2', {}, 'Open to join'), ui.open = h('div', { class: 'glist' })),
    ui.liveBox = h('section', {}, h('h2', {}, 'Live now'), ui.live = h('div', { class: 'gcards' }), ui.noLive = h('p', { class: 'empty' })));
}

export function renderGames() {
  const l = S.lobby;
  if (!l || !S.rules) return;
  const badge = $('#live-count');
  badge.textContent = l.live.length + l.rooms.length;
  badge.hidden = !(l.live.length + l.rooms.length);
  if ($('#games').hidden) return;
  if (!ui) build();

  const mine = (r) => S.rooms.has(r.id);
  const rooms = l.rooms.filter((r) => mine(r) || fits(r, r.size)).sort(order((r) => r.startsAt ?? r.size - r.players.length));
  rooms.sort((a, b) => mine(b) - mine(a) || (a.players.length === a.size) - (b.players.length === b.size));
  const live = l.live.filter((m) => fits(m, m.players.length)).sort(order((m) => m.left));
  const held = [...l.rooms, ...l.live].reduce((sum, g) => sum + g.stake * g.players.length, 0);
  ui.sum.textContent = `${l.live.length} live, ${l.rooms.length} waiting, ${money(held)} play money staked, ${l.online} ${l.online === 1 ? 'player' : 'players'} online`;
  if (ui.names) ui.names.replaceChildren(...(l.names?.length ? ['Online now: ', h('b', {}, l.names.join(', ')), l.online > l.names.length ? ` and ${l.online - l.names.length} more` : ''] : []));
  ui.n_all.textContent = rooms.length + live.length; ui.n_open.textContent = rooms.length; ui.n_live.textContent = live.length;
  for (const b of $('#games').querySelectorAll('[data-show]')) b.setAttribute('aria-pressed', String(b.dataset.show === F.show));
  ui.openBox.hidden = F.show === 'live';
  ui.liveBox.hidden = F.show === 'open';

  const sig = JSON.stringify([rooms, [...S.rooms.keys()], filtered()]);
  if (sig !== shownOpen) {
    shownOpen = sig;
    ui.open.replaceChildren(...(rooms.length
      ? [h('div', { class: 'grow ghead', 'aria-hidden': 'true' }, ['Stake', 'Players', 'Seats', 'Length', 'Starts', 'Winner gets', ''].map((t) => h('span', {}, t))), ...rooms.map((r) => roomRow(r, mine(r)))]
      : [h('p', { class: 'empty' }, filtered() ? 'No open match fits these filters.' : 'Nobody is waiting right now. Create a match and it will be listed here for everyone.')]));
    tickOpens();
  }

  const keep = new Set(live.map((m) => m.id));
  for (const [id, c] of cards) if (!keep.has(id)) { c.el.remove(); cards.delete(id); }
  live.forEach((m, i) => {
    let c = cards.get(m.id);
    if (!c) cards.set(m.id, c = liveCard(m));
    c.update(m);
    if (ui.live.children[i] !== c.el) ui.live.insertBefore(c.el, ui.live.children[i] ?? null);
  });
  ui.noLive.hidden = live.length > 0;
  ui.noLive.textContent = filtered() ? 'No live match fits these filters.' : 'No matches are running. They show up here the moment one starts, and anyone can watch.';
  tickGames();
}

const cell = (label, ...kids) => h('div', { 'data-l': label }, kids);

function roomRow(r, yours) {
  const free = r.size - r.players.length;
  return h('div', { class: `grow ${yours ? 'yours' : ''}` },
    h('div', { class: 'gstake' }, h('b', {}, money(r.stake))),
    cell('Players', h('b', {}, r.players.join(', ')), yours && h('small', {}, 'Your seat')),
    cell('Seats', h('span', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: r.size }, (_, i) => h('i', { class: i < r.players.length ? 'on' : '' }))), `${r.players.length} of ${r.size}`),
    cell('Length', lengthText(r.minutes)),
    cell('Starts', r.startsAt ? [`${OPEN[r.start]} open`, h('small', { class: 'num', 'data-open': r.start })] : 'When full'),
    cell('Winner gets', h('b', { class: 'prize' }, money(prizeOf(r.stake, r.size)))),
    yours ? h('button', { class: 'btn', onclick: () => giveUpSeat(r.id) }, 'Leave')
      : h('button', { class: 'btn volt', disabled: !free, onclick: () => joinMatch({ roomId: r.id }) }, free ? `Join for ${money(r.stake)}` : 'Full'));
}

function liveCard(m) {
  const duel = m.players.length === 2;
  const time = h('b', { class: 'gtime' }), list = h('div', { class: 'gplayers' }), bar = h('i'), eyes = h('span', { class: 'mute' });
  const names = m.players.map((p) => p.name).join(' against ');
  const open = h('a', { class: 'btn', href: `#/watch/${m.id}` });
  const el = h('article', { class: 'gcard' },
    h('header', {}, h('div', {}, h('b', {}, m.cup ? `${money(m.cup.entry)} cup` : `${money(m.stake)} ${duel ? '1v1' : `with ${m.players.length} players`}`), h('small', {}, `${lengthText(m.minutes)}, ${m.cup ? m.cup.label.toLowerCase() : `winner gets ${money(prizeOf(m.stake, m.players.length))}`}`)), time),
    list, duel && h('div', { class: 'tug', 'aria-hidden': 'true' }, bar),
    h('footer', {}, eyes, open));
  return {
    el, time,
    update(now) {
      this.live = now.live;
      const yours = S.matches.has(m.id), label = yours ? 'Back to your match' : 'Watch';
      if (open.textContent !== label) { open.textContent = label; open.className = `btn ${yours ? 'volt' : ''}`; open.setAttribute('aria-label', `${label}: ${names}`); }
      this.endsAt = performance.now() + now.left;
      eyes.textContent = now.watchers ? `${now.watchers} watching` : '';
      const top = Math.max(...now.players.map((p) => p.pnl));
      // A 1v1 keeps its sides so the bar underneath lines up; bigger matches are ranked.
      const rows = duel ? now.players : [...now.players].sort((a, b) => b.pnl - a.pnl);
      list.replaceChildren(...rows.map((p) => h('p', { class: p.pnl === top && top !== 0 ? 'lead' : '' }, h('b', {}, p.name), h('span', { class: `num ${tone(p.pnl)}` }, pnlText(p.pnl)))));
      if (duel) bar.style.transform = `scaleX(${0.5 + 0.48 * Math.tanh((now.players[0].pnl - now.players[1].pnl) / 150000)})`;
    },
  };
}

export function tickGames() {
  for (const c of cards.values()) c.time.textContent = c.live ? clock(c.endsAt - performance.now()) : 'Starting';
}
