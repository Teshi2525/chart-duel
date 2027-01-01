import { $, h, money, pnlText, tone, lengthText, clock, toast } from './dom.js';
import { S } from './state.js';
import { say, api, LOCAL } from './net.js';
import { signIn } from './account.js';
import { play } from './sound.js';

/** The Compete pages: #/compete is the leaderboard with the weekly race, #/cups the knockout cups, #/cups/<id> one bracket. */
const root = $('#compete');
const C = { tab: 'week', board: null, loadedAt: 0, drawn: '', page: '', cup: null };
const F = { size: 4, minutes: 1, entry: 100 };
const ENTRIES = [10, 50, 100, 500];
const PLACE = ['1st', '2nd', '3rd'];
const placeText = (n) => PLACE[n - 1] ?? `${n}th`;
const mine = (c) => !!S.user && c.players.some((p) => p.name === S.user.name);
/** The cup you are still in. */
export const myCup = () => S.lobby?.cups?.find((c) => c.state !== 'done' && c.players.some((p) => p.name === S.user?.name && !p.out));

function send(msg) {
  if (!S.user) return signIn();
  if (!say(msg)) toast('Reconnecting. Try again in a moment.');
}

export function enterCompete(page, id) {
  Object.assign(C, { page, cup: page === 'cups' ? id : null, drawn: '' });
  if (page === 'compete') loadBoard();
  renderCompete();
}

async function loadBoard() {
  C.loadedAt = performance.now();
  try { C.board = await api('board'); C.boardAt = performance.now(); C.failed = false; } catch { C.failed = true; }
  C.drawn = '';
  renderCompete();
}

export function renderCompete() {
  if (root.hidden || !S.rules || !S.lobby) return;
  if (C.page === 'compete' && performance.now() - C.loadedAt > 15_000) loadBoard();
  const sig = JSON.stringify([C.page, C.cup, C.tab, F, S.user?.name, C.page === 'cups' ? S.lobby.cups.map((c) => ({ ...c, nextIn: null })) : C.loadedAt]);
  if (sig === C.drawn) return;
  C.drawn = sig;
  const focus = document.activeElement?.closest?.('#compete') && document.activeElement.dataset.k;
  const link = (page, label) => h('a', { href: `#/${page}`, 'aria-current': C.page === page && 'page' }, label);
  const one = C.cup && S.lobby.cups.find((c) => c.id === C.cup);
  root.replaceChildren(
    h('div', { class: 'games-head' }, h('h1', {}, one ? cupName(one) : C.page === 'cups' ? 'Knockout cups' : 'Leaderboard'), h('nav', { class: 'two', 'aria-label': 'Compete' }, link('compete', 'Leaderboard'), link('cups', 'Cups'))),
    ...(C.page === 'cups' ? cupsPage(one) : boardPage()));
  if (focus) $(`[data-k="${focus}"]`, root)?.focus({ preventScroll: true });
  tickCompete();
}

// ---------- leaderboard ----------
function boardPage() {
  const b = C.board;
  if (!b) return [h('p', { class: 'empty' }, C.failed ? "Couldn't load the leaderboard. Trying again." : 'Loading…')];
  const tab = (k, label) => h('button', { 'aria-pressed': String(C.tab === k), 'data-k': `tab-${k}`, onclick: () => { C.tab = k; play('chip'); renderCompete(); } }, label);
  const { rows, me, total } = b[C.tab], week = C.tab === 'week';
  const line = (r) => h('tr', { class: r.name === S.user?.name ? 'me' : '' },
    h('td', { class: `num ${r.place < 4 ? 'top3' : ''}` }, r.place), h('td', {}, h('b', {}, r.name)), week && h('td', { class: 'num' }, h('b', {}, r.points)),
    h('td', { class: 'num' }, `${r.won} of ${r.played}`), h('td', { class: 'num rate' }, `${Math.round(100 * r.won / r.played)}%`), h('td', { class: `num ${tone(r.net)}` }, pnlText(r.net)));
  const prizes = S.rules.weekPrizes;
  return [h('div', { class: 'cgrid' },
    h('section', { class: 'panel' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Period' }, tab('week', 'This week'), tab('today', 'Today'), tab('all', 'All time')),
      rows.length
        ? h('div', { class: 'scroll' }, h('table', { class: 'board-table' }, h('tr', {}, ['#', 'Player', week && 'Points', 'Won', 'Win rate', 'Net winnings'].filter(Boolean).map((t) => h('th', { class: t === 'Win rate' ? 'rate' : '' }, t))),
          rows.map(line), me && me.place > rows.length && [h('tr', { class: 'gap' }, h('td', { colspan: 6 }, '…')), line(me)]))
        : h('p', { class: 'empty' }, `Nobody has finished a staked match ${{ week: 'this week', today: 'today', all: 'yet' }[C.tab]}. First place is open.`),
      total > rows.length && h('p', { class: 'mute note' }, `${total} players in total`)),
    h('aside', { class: 'panel' },
      h('h2', {}, 'Weekly race'),
      h('p', { class: 'mute' }, 'Ends in ', C.ends = h('b', { class: 'num' })),
      h('ol', { class: 'podium' }, prizes.map((p, i) => h('li', {}, h('span', {}, PLACE[i]), h('b', {}, money(p)), h('small', {}, b.week.rows[i]?.points ? b.week.rows[i].name : 'Open')))),
      h('p', {}, me && week ? `You are ${placeText(me.place)} with ${me.points} ${me.points === 1 ? 'point' : 'points'}.` : 'Win any staked match to get on the table.'),
      h('p', { class: 'mute note' }, 'You get a point for every player you beat, and at most 3 a day from the same player. Practice does not count. Starts again every Monday at 00:00 UTC.'),
      LOCAL && h('p', { class: 'mute note' }, 'On this version the table only has you, your invited friends and the bots on this device.'),
      b.last.length > 0 && [h('h3', {}, "Last week's winners"), b.last.map((w) => h('p', { class: 'lastwin' }, h('span', {}, `${placeText(w.place)} `, h('b', {}, w.name)), h('b', { class: 'num up' }, money(w.amount))))]))];
}

// ---------- cups ----------
const cupName = (c) => `${money(c.entry)} cup`;
const roundName = (c, i) => ['Final', 'Semi-finals', 'Quarter-finals', 'Round of 16'][c.total - 1 - i];

function cupsPage(one) {
  if (C.cup) return one ? [cupHead(one), bracket(one)] : [h('p', { class: 'empty' }, 'This cup is over or no longer exists.'), h('a', { class: 'btn', href: '#/cups' }, 'All cups')];
  const cups = S.lobby.cups, by = (s) => cups.filter((c) => c.state === s).sort((a, b) => mine(b) - mine(a) || b.players.length - a.players.length);
  const list = (title, cs, empty) => (cs.length || empty) && h('section', {}, h('h2', {}, title), cs.length ? h('div', { class: 'gcards' }, cs.map(card)) : h('p', { class: 'empty' }, empty));
  return [h('div', { class: 'cgrid' },
    h('div', {}, ...[list('Open to join', by('open'), 'No cup is waiting for players. Open one and it will be listed here for everyone.'), list('Being played', by('live')), list('Finished', by('done'))].filter(Boolean)),
    maker())];
}

function maker() {
  const pick = (k, label, opts) => h('fieldset', {}, h('legend', {}, label), h('div', { class: 'seg' }, opts.map(([v, t]) => h('button', { 'aria-pressed': String(F[k] === v), 'data-k': `${k}-${v}`, onclick: () => { F[k] = v; play('chip'); renderCompete(); } }, t))));
  const pot = F.entry * 100 * F.size, paid = pot - Math.round(pot * S.rules.feeRate), second = Math.floor(paid * S.rules.cupSecond), busy = myCup();
  return h('aside', { class: 'panel maker' }, h('h2', {}, 'Open a cup'),
    pick('size', 'Players', S.rules.cupSizes.map((n) => [n, n])), pick('entry', 'Entry', ENTRIES.map((n) => [n, money(n * 100)])), pick('minutes', 'Each match', S.rules.cupMinutes.map((m) => [m, lengthText(m)])),
    h('div', { class: 'pot' }, h('div', {}, h('span', { class: 'mute' }, 'Winner gets'), h('b', {}, money(paid - second))), h('p', {}, `2nd gets ${money(second)}`, h('br'), '5% fee taken')),
    h('button', { class: 'btn volt', disabled: !!busy, onclick: () => send({ t: 'cupCreate', cfg: { ...F, entry: F.entry * 100 } }) }, busy ? 'You are in a cup' : `Open it for ${money(F.entry * 100)}`),
    h('p', { class: 'mute note' }, '1v1 matches. Win and you go on, lose and you are out. There are 10 seconds between rounds, so stay on the site.'));
}

function card(c) {
  const champ = c.players.find((p) => p.place === 1), yours = mine(c);
  return h('article', { class: `gcard ${yours ? 'yours' : ''}` },
    h('header', {}, h('div', {}, h('b', {}, cupName(c)), h('small', {}, `${c.state === 'open' ? c.size : c.players.length} players, ${lengthText(c.minutes)} matches`)),
      h('b', { class: 'gtime' }, c.state === 'open' ? `${c.players.length}/${c.size}` : c.state === 'live' ? c.label : 'Over')),
    champ ? h('p', {}, h('b', {}, champ.name), ` won ${money(c.prizes[0])}`) : h('p', {}, 'Winner gets ', h('b', { class: 'prize' }, money(c.prizes[0]))),
    h('div', { class: 'seats' }, c.state === 'open' && [c.players.map((p) => h('span', {}, p.name)), h('span', { class: 'free' }, `${c.size - c.players.length} open`)]),
    h('footer', {}, h('a', { class: 'btn', href: `#/cups/${c.id}` }, c.state === 'open' ? 'Details' : 'Bracket'), joinButton(c)));
}
function joinButton(c) {
  if (c.state !== 'open') return null;
  if (mine(c)) return h('button', { class: 'btn', onclick: () => send({ t: 'cupLeave' }) }, 'Leave');
  return h('button', { class: 'btn volt', disabled: !!myCup(), onclick: () => send({ t: 'cupJoin', id: c.id }) }, `Join for ${money(c.entry)}`);
}

function cupHead(c) {
  const champ = c.players.find((p) => p.place === 1), owner = c.players[0].name === S.user?.name;
  const you = c.players.find((p) => p.name === S.user?.name);
  return h('div', { class: 'panel cuphead' },
    h('div', {},
      h('p', {}, champ ? [h('b', { class: 'prize' }, champ.name), ` won the cup and ${money(c.prizes[0])}`]
        : c.state === 'open' ? `${c.players.length} of ${c.size} players are in. It starts when it is full.`
          : c.nextIn !== null ? [`${c.label} starts in `, C.next = h('b', { class: 'num' })] : `${c.label} is being played.`),
      h('p', { class: 'mute' }, `${lengthText(c.minutes)} matches. Winner gets ${money(c.prizes[0])}, 2nd gets ${money(c.prizes[1])}.${you?.out ? ` You are out${you.place ? `, ${placeText(you.place)} place` : ''}.` : ''}`)),
    h('div', { class: 'acts' },
      c.state === 'open' && owner && h('button', { class: 'btn volt', disabled: c.players.length < 3, onclick: () => send({ t: 'cupStart' }) }, c.players.length < 3 ? 'Start early with 3 or more' : `Start now with ${c.players.length}`),
      !LOCAL && c.state === 'open' && h('button', { class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(location.href); toast('Link copied. Anyone with an account can join.'); } catch { toast(`Send this link: ${location.href}`); } } }, 'Copy link'),
      joinButton(c), h('a', { class: 'btn', href: '#/cups' }, 'All cups')));
}

function bracket(c) {
  if (c.state === 'open') return h('div', { class: 'seats big' }, c.players.map((p) => h('span', {}, p.name)), Array.from({ length: c.size - c.players.length }, () => h('span', { class: 'free' }, 'Open')));
  const columns = Array.from({ length: c.total }, (_, i) => c.rounds[i] ?? Array.from({ length: 2 ** (c.total - 1 - i) }, () => null));
  return h('div', { class: 'scroll' }, h('div', { class: 'bracket' }, columns.map((games, i) => h('section', {}, h('h3', {}, roundName(c, i)), h('div', {}, games.map((g) => pair(c, g)))))));
}
function pair(c, g) {
  const row = (i) => {
    const name = g?.names[i], won = name && g.winner === name;
    return h('p', { class: `${won ? 'won' : g?.winner ? 'lost' : ''} ${name && name === S.user?.name ? 'me' : ''}` }, h('b', {}, name ?? (g ? 'Free pass' : 'To be decided')), g?.pnls && h('span', { class: `num ${tone(g.pnls[i])}` }, pnlText(g.pnls[i])));
  };
  const body = [row(0), row(1)];
  return g?.matchId ? h('a', { class: 'tie live', href: `#/watch/${g.matchId}`, title: 'Watch this match' }, body) : h('div', { class: 'tie' }, body);
}

export function tickCompete() {
  if (root.hidden) return;
  if (C.page === 'compete' && C.board && C.ends) C.ends.textContent = clock(C.board.endsIn - (performance.now() - C.boardAt));
  const c = C.cup && S.lobby?.cups.find((x) => x.id === C.cup);
  if (c && c.nextIn !== null && C.next) C.next.textContent = clock(c.nextIn - (performance.now() - S.lobbyAt));
  if (C.page === 'compete') renderCompete();
}

export function onCup(m) {
  const c = S.lobby?.cups?.find((x) => x.id === m.id);
  if (m.event === 'in') { play('lead'); if (!S.match) location.hash = `#/cups/${m.id}`; toast('You are in the cup. Good luck!'); }
  if (m.event === 'left') toast('You left the cup. Your entry is back in your balance.');
  if (m.event === 'start') { play('bell'); toast(`${c ? `The ${cupName(c)}` : 'Your cup'} is starting. Your first match is coming up.`); }
}
export const onPrize = (m) => { play('win'); toast(`You came ${placeText(m.place)} in last week's race and won ${money(m.amount)}!`); };
