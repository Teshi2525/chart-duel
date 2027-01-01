import { $, h, money, pnlText, tone, clock } from './dom.js';
import { S } from './state.js';
import { against, showResult } from './match.js';
import { showSeats } from './lobby.js';

/** The strip with everything you are in right now. It stays on every page, so you can step out of a match and back in. */
const dock = $('#dock');
let drawn = '', live = [];

export function drawDock() {
  const here = S.match?.id;
  const sig = JSON.stringify([here, [...S.rooms.values()].map((r) => [r.id, r.players.length]), [...S.matches.keys()], [...S.results.keys()]]);
  if (sig !== drawn) {
    drawn = sig;
    live = [];
    dock.replaceChildren(...[
      here && h('a', { class: 'out', href: '#/', title: 'The match keeps running' }, '← Lobby'),
      ...[...S.matches.values()].map((m) => {
        const time = h('span', { class: 'num' }), pnl = h('b', { class: 'num' });
        live.push({ m, time, pnl });
        return h('a', { href: `#/match/${m.id}`, 'aria-current': m.id === here && 'page' }, h('b', {}, against(m)), time, pnl);
      }),
      ...[...S.rooms.values()].map((r) => h('a', { class: 'wait-chip', href: '#/', onclick: showSeats }, h('b', {}, `${money(r.stake)} seat`), h('span', {}, `waiting, ${r.players.length} of ${r.size}`))),
      ...[...S.results.values()].map((r) => {
        const me = r.players[r.you];
        return h('button', { class: me.won ? 'won' : '', onclick: () => showResult(r) }, h('b', {}, against(r)), h('span', {}, r.practice ? 'Finished' : r.refunded ? 'Refunded' : me.won ? `Won ${money(me.payout)}` : 'Lost'));
      })].filter(Boolean));
    dock.hidden = !dock.children.length;
  }
  tickDock();
}

export function tickDock() {
  for (const { m, time, pnl } of live) {
    const now = m.view?.pnls[m.you] ?? 0, text = m.live ? clock(m.endsAt - performance.now()) : 'Starting';
    if (time.textContent !== text) time.textContent = text;
    pnl.textContent = pnlText(now);
    pnl.className = `num ${tone(now)}`;
  }
}
