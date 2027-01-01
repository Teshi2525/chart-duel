import { $, h, money, pnlText, tone, lengthText, clock, toast, QUICK_STAKES } from './dom.js';
import { S, saveSlip, serverNow, fmtPrice } from './state.js';
import { say, api, friends } from './net.js';
import { inviteFriend, inviteBox } from './friends.js';
import { play } from './sound.js';
import { burst } from './fx.js';
import { signIn } from './account.js';

export const OPEN = { now: 'Now', tokyo: 'Tokyo', london: 'London', newyork: 'New York' };
export const sizeName = (n) => (n === 2 ? '1v1' : `${n} players`);
export const prizeOf = (stake, size) => stake * size - Math.round(stake * size * S.rules.feeRate);

function send(msg) {
  if (!S.user) return signIn();
  if (!say(msg)) toast('Reconnecting. Try again in a moment.');
}
export const joinMatch = (cfg) => send({ t: 'join', cfg });
export const giveUpSeat = (id) => send({ t: 'leave', id });
export function showSeats() { S.adding = false; renderSlip(); }
export const practice = (minutes) => send({ t: 'practice', minutes });

export function renderSlip() {
  const box = $('#slip');
  if (!S.rules) return;
  if (S.rooms.size && !S.adding) return renderWaiting(box);
  const s = S.slip;
  const set = (k, v) => () => { s[k] = v; saveSlip(); play('chip'); renderSlip(); $(`[data-k="${k}-${v}"]`, box)?.focus({ preventScroll: true }); };
  const seg = (k, legend, opts) => h('fieldset', {}, h('legend', {}, legend), h('div', { class: 'seg' }, opts.map(([v, label, sub]) =>
    h('button', { 'aria-pressed': String(s[k] === v), 'data-k': `${k}-${v}`, onclick: set(k, v) }, label, sub))));
  const win = h('b', { class: 'bump' });
  const sub = h('p');
  const sums = () => {
    const ok = Number.isInteger(s.stake) && s.stake >= 10 && s.stake <= 50000;
    win.textContent = ok ? money(prizeOf(s.stake * 100, s.size)) : '$—';
    sub.replaceChildren(`${s.size} × ${ok ? money(s.stake * 100) : '—'}`, h('br'), '5% fee taken');
  };
  const input = h('input', { type: 'number', id: 'stake', min: 10, max: 50000, step: 1, value: s.stake, inputmode: 'numeric', 'aria-label': 'Your stake in dollars',
    oninput: () => { s.stake = Number(input.value); saveSlip(); sums(); for (const c of box.querySelectorAll('.stakes button')) c.setAttribute('aria-pressed', String(Number(c.dataset.v) === s.stake)); } });
  sums();
  box.replaceChildren(...[
    S.rooms.size > 0 && h('button', { class: 'btn seats-back', onclick: showSeats }, `← ${S.rooms.size === 1 ? 'Your waiting seat' : `Your ${S.rooms.size} waiting seats`}`),
    seg('size', 'Match', S.rules.sizes.map((n) => [n, sizeName(n)])),
    h('fieldset', {}, h('legend', {}, 'Your stake'),
      h('div', { class: 'seg stakes' }, QUICK_STAKES.map((d) => h('button', { 'aria-pressed': String(s.stake === d), 'data-v': d, 'data-k': `stake-${d}`, onclick: set('stake', d) }, money(d * 100)))),
      h('div', { class: 'stake-row' }, h('span', { class: 'num' }, '$'), input)),
    seg('minutes', 'Length', S.rules.minutes.map((m) => [m, lengthText(m)])),
    seg('start', 'Starts', [['now', 'Now', h('small', {}, 'when full')], ...S.rules.starts.filter((k) => k !== 'now').map((k) => [k, OPEN[k], h('small', { class: 'num', 'data-open': k })])]),
    h('div', { class: 'pot' }, h('div', {}, h('span', { class: 'mute' }, 'Winner gets'), win), sub),
    h('button', { class: 'play', onclick: (e) => {
      if (!(Number.isInteger(s.stake) && s.stake >= 10 && s.stake <= 50000)) { toast('Stakes run from $10 to $50,000 in whole dollars'); input.focus(); return; }
      if (S.user) burst(e.currentTarget, '#dcff3c', 40);
      play('slam');
      joinMatch({ ...s, stake: s.stake * 100 });
    } }, s.start === 'now' ? 'Find a match' : `Book ${OPEN[s.start]} seat`),
    friends && h('button', { class: 'btn friend', onclick: inviteFriend }, 'Invite a friend to this match'),
    h('div', { class: 'practice' }, 'Practice against a bot, free:', S.rules.practiceMinutes.map((m) => h('button', { class: 'btn', onclick: () => practice(m) }, `${m} min`)))].filter(Boolean));
  tickOpens();
}

function renderWaiting(box) {
  const typed = $('.invite input', box) === document.activeElement;
  box.replaceChildren(...[...S.rooms.values()].map(waitingSeat),
    h('button', { class: 'btn another', onclick: () => { S.adding = true; renderSlip(); } }, 'Play another match meanwhile'));
  if (typed) $('.invite input', box)?.select();
  tickOpens();
}
function waitingSeat(r) {
  const free = r.size - r.players.length;
  const link = friends?.link(r.id), visit = friends?.isVisit(r.id);
  return h('div', { class: `wait ${S.rooms.size > 1 ? 'small' : ''}` },
    h('div', { class: 'radar' }, h('span', {}, `${r.players.length}/${r.size}`)),
    h('h2', {}, r.startsAt ? `${OPEN[r.start]} seat booked` : link ? 'Waiting for your friend' : visit ? 'You are in' : 'Finding opponents'),
    r.startsAt
      ? h('p', {}, 'Starts in ', h('b', { class: 'num', 'data-open': r.start }), '. Keep this page open.')
      : link ? inviteBox(r.id, link) : visit ? h('p', { class: 'mute' }, 'The match starts when every seat is taken. Keep this page open.') : h('p', { class: 'mute' }, 'Your seat is listed in the lobby. The match starts the moment it fills.'),
    h('p', { style: 'margin-top:8px' }, `${money(r.stake)} stake, ${lengthText(r.minutes)}, winner gets up to ${money(prizeOf(r.stake, r.size))}`),
    h('div', { class: 'seats' }, r.players.map((p) => h('span', {}, p)), Array.from({ length: free }, () => h('span', { class: 'free' }, 'Open seat'))),
    h('button', { class: 'btn', onclick: () => giveUpSeat(r.id) }, 'Leave and get my stake back'));
}

let shownRooms = '';
export function renderFloor() {
  const l = S.lobby;
  if (!l || !S.rules) return;
  const sig = JSON.stringify([l.rooms, [...S.rooms.keys()]]);
  if (sig !== shownRooms) {
    shownRooms = sig;
    const rooms = l.rooms.filter((r) => !S.rooms.has(r.id) && r.players.length < r.size).sort((a, b) => b.stake - a.stake);
    $('#rooms').replaceChildren(...(rooms.length ? rooms.map((r) => h('div', { class: 'room' },
      h('div', {}, h('b', {}, `${r.players.join(', ')} ${r.players.length > 1 ? 'are' : 'is'} waiting`), h('small', {}, `${sizeName(r.size)}, ${lengthText(r.minutes)}, ${r.startsAt ? `${OPEN[r.start]} open` : 'starts when full'}`)),
      h('span', { class: 'prize' }, money(prizeOf(r.stake, r.size))),
      h('button', { class: 'btn volt', onclick: () => joinMatch({ roomId: r.id }) }, `Join for ${money(r.stake)}`)))
      : [h('p', { class: 'empty' }, S.rooms.size ? 'Yours is the only open seat right now.' : 'No one is waiting right now. Open the first seat, or warm up against the bot.')]));
  }
  $('#live').replaceChildren(...(l.live.length ? l.live.map((m) => h('div', { class: 'duel' },
    [...m.players].sort((a, b) => b.pnl - a.pnl).map((p) => h('p', {}, h('b', {}, p.name), h('span', { class: `num ${tone(p.pnl)}` }, pnlText(p.pnl)))),
    h('small', {}, `${m.cup ? `${money(m.cup.entry)} cup, ${m.cup.label.toLowerCase()}` : `${money(m.stake * m.players.length)} pot`}, ${clock(Math.min(m.left, m.minutes * 60000))} left`)))
    : [h('p', { class: 'empty' }, 'No matches running.')]));
  $('#wins').replaceChildren(...(l.wins.length ? l.wins.slice(0, 6).map((w) => h('div', { class: 'win' },
    h('p', {}, h('b', {}, w.name), h('b', { class: 'num up' }, money(w.payout))), h('small', {}, w.kind === 'cup' ? 'Won a knockout cup' : `${pnlText(w.pnl)} P&L in ${lengthText(w.minutes)}`)))
    : [h('p', { class: 'empty' }, 'The first winner will show up here.')]));
}

export async function renderLeaders() {
  try {
    const { rows } = await api('leaderboard');
    $('#leaders').replaceChildren(rows.length
      ? h('table', {}, h('tr', {}, ['#', 'Player', 'Won', 'Net winnings'].map((t) => h('th', {}, t))), rows.slice(0, 10).map((r, i) => h('tr', {},
        h('td', { class: 'num' }, i + 1), h('td', {}, h('b', {}, r.name)), h('td', { class: 'num' }, `${r.won} of ${r.played}`), h('td', { class: `num ${tone(r.net)}` }, pnlText(r.net)))))
      : h('p', { class: 'empty' }, 'Nobody has finished a staked match yet. First place is open.'));
  } catch { $('#leaders').replaceChildren(h('p', { class: 'empty' }, "Couldn't load the leaderboard.")); }
}

export function tickOpens() {
  const opens = S.lobby?.opens;
  if (!opens) return;
  const box = $('#opens');
  if (!box.children.length) box.append(...['london', 'newyork'].map((k) => h('div', {}, h('span', { class: 'mute' }, `${OPEN[k]} open`), h('b', { 'data-open': k }))));
  for (const el of document.querySelectorAll('[data-open]')) el.textContent = clock(opens[el.dataset.open] - serverNow());
}

export function renderTape() {
  const tape = $('#tape');
  if (!tape.children.length) {
    const run = () => Array.from({ length: 4 }, () => Object.keys(S.inst).map((s) => h('span', { class: 'q' }, h('b', {}, s), ' ', h('span', { class: 'mute' }, S.inst[s].name), h('span', { class: 'num', 'data-px': s }))));
    tape.append(h('div', { class: 'tape-run' }, run(), run()));
  }
  for (const el of tape.querySelectorAll('[data-px]')) {
    const s = el.dataset.px;
    el.textContent = `${fmtPrice(s, S.prices[s])} ${S.dir[s] < 0 ? '▼' : '▲'}`;
    el.className = `num ${S.dir[s] < 0 ? 'down' : 'up'}`;
  }
}
