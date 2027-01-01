import { $, h, money, pnlText, tone, lengthText, clock, toast } from './dom.js';
import { S, HOME, fmtPrice, feeds, useFeed } from './state.js';
import { say, friends } from './net.js';
import { play } from './sound.js';
import { burst, shake, fly, callout, confetti, countUp } from './fx.js';
import { drawRace } from './chart.js';
import { Chart } from './tvchart.js';
import { joinMatch, practice } from './lobby.js';
import { drawDock } from './dock.js';
import { showPage } from './nav.js';

const COLORS = ['#a67bff', '#ff9d4d', '#4db8ff', '#ff6fc8', '#f5f2ff'];
const root = $('#match'), overlay = $('#overlay');
let ui, chart, qty = 1, lastSecond = null, showing = null; // showing: 'versus' or 'result', whatever covers the screen

export const against = (m) => { const names = m.players.filter((_, i) => i !== m.you).map((p) => p.name); return names.length > 2 ? `${names.length} players` : names.join(' and '); };
function cover(kind, el) { showing = kind; overlay.replaceChildren(el); overlay.hidden = false; }
function uncover() { showing = null; overlay.hidden = true; }

/** A match of yours started, or is still running after a reconnect. It opens by itself unless you are busy in another one. */
export function onMatch(m) {
  const old = S.matches.get(m.id), now = performance.now();
  S.rooms.delete(m.from);
  const game = Object.assign(old ?? { view: null, lead: 0, fills: [] }, m, { feed: m.feed ?? 'main', goAt: now + m.goIn, endsAt: now + m.endsIn, live: m.goIn <= 0 });
  S.matches.set(m.id, game);
  if (old || m.resumed) return showPage();
  // The next round of a cup opens over the last result: there are only seconds in between.
  if (m.cup && !S.match && showing === 'result') uncover();
  if (S.match || showing === 'result') { play('lead'); toast(`Your match against ${against(m)} is starting. Open it above.`); drawDock(); return; }
  $('#dialog').close();
  location.hash = `#/match/${m.id}`;
}

/** Puts one of your matches on the screen. The others keep running. */
export function enterMatch(id) {
  if (S.match?.id === id && ui) return;
  exitMatch();
  const m = S.match = S.matches.get(id);
  lastSecond = null;
  useFeed(m.feed);
  document.body.classList.add('in-match');
  build();
  chart.fills = m.fills;
  if (m.view) drawState();
  if (!m.live) versus();
}
/** Takes the match off the screen. It goes on without you watching. */
export function exitMatch() {
  if (!S.match) return;
  chart?.destroy();
  S.match = null; ui = null; chart = null;
  document.body.classList.remove('in-match', 'final');
  if (showing === 'versus') uncover();
  useFeed('main');
}
/** Forgets a match that is over, and goes back to the page you came from. */
export function dropMatch(id) {
  S.matches.delete(id);
  if (S.match?.id === id || location.hash === `#/match/${id}`) history.replaceState(null, '', S.match?.back ?? '#/');
  if (S.match?.id === id) exitMatch();
  showPage();
}

function build() {
  const m = S.match;
  const rivals = m.players.map((p, i) => ({ ...p, i })).filter((p) => p.i !== m.you);
  ui = { rivals: {}, tabs: {} };
  const buy = h('button', { class: 'side buy', onclick: () => order(1) }, 'Buy', ui.ask = h('small'));
  const sell = h('button', { class: 'side sell', onclick: () => order(-1) }, 'Sell', ui.bid = h('small'));
  Object.assign(ui, { buy, sell });
  const host = h('div', { role: 'group', 'aria-label': 'Price chart' });
  chart?.destroy();
  root.replaceChildren(
    h('div', { class: 'ring' },
      h('div', { class: 'corner you' }, h('div', { class: 'who' }, 'You'), ui.mine = h('div', { class: 'pnl' }, '$0')),
      h('div', { class: 'timer' }, ui.time = h('b', {}, clock(m.minutes * 60000)), h('span', {}, m.cup ? `${money(m.cup.entry)} cup, ${m.cup.label.toLowerCase()}` : m.practice ? 'Practice, no stake' : `Winner gets ${money(m.prize)}`)),
      h('div', { class: 'corner them' }, rivals.length === 1
        ? [h('div', { class: 'who' }, rivals[0].name), ui.rivals[rivals[0].i] = h('div', { class: 'pnl' }, '$0')]
        : h('div', { class: 'rivals' }, rivals.map((r) => h('p', {}, h('span', { class: 'who', style: 'font-size:1.05rem' }, r.name), ui.rivals[r.i] = h('span', { class: 'num' }, '$0')))))),
    h('div', { class: 'tug', 'aria-hidden': 'true' }, ui.tug = h('i', { style: 'transform:scaleX(.5)' })),
    h('div', { class: 'pit' },
      ui.board = h('div', { class: 'board' },
        h('div', { class: 'tabs' }, Object.keys(S.inst).map((s) => {
          const t = ui.tabs[s] = { px: h('span', { class: 'num px' }), held: h('span', { class: 'held num' }) };
          return t.btn = h('button', { onclick: () => pick(s), title: `${S.inst[s].name}, 1 contract is ${S.inst[s].unit}` }, h('span', {}, s, ' ', t.held), t.px);
        })), host),
      h('div', { class: 'pad' },
        ui.pos = h('div', { class: 'pos' }),
        ui.qty = h('div', { class: 'qty', role: 'group', 'aria-label': 'Contracts' }, [1, 2, 3, 4, 5].map((n) => h('button', { 'aria-label': `${n} contracts`, onclick: () => setQty(n) }, n))),
        h('div', { class: 'sides' }, buy, sell),
        ui.close = h('button', { class: 'btn flat', onclick: close }, 'Close position'),
        h('div', { class: 'emotes' }, S.rules.emotes.map((e) => h('button', { 'aria-label': `Send ${e}`, onclick: () => say({ t: 'emote', id: m.id, emoji: e }) }, e))),
        h('p', { class: 'keys' }, h('kbd', {}, 'B'), ' buy  ', h('kbd', {}, 'S'), ' sell  ', h('kbd', {}, 'C'), ' close  ', h('kbd', {}, '1–5'), ' size'))));
  chart = new Chart(host);
  setQty(qty);
  pick(HOME);
}

function pick(s) {
  chart.show(s);
  for (const [k, t] of Object.entries(ui.tabs)) t.btn.setAttribute('aria-pressed', String(k === s));
  paint();
}
function setQty(n) { qty = n; [...ui.qty.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i + 1 === n))); }
function order(side) { if (!say({ t: 'order', id: S.match.id, symbol: chart.symbol, side, qty })) toast('Reconnecting. That order was not sent.'); }
function close() { if (!say({ t: 'close', id: S.match.id, symbol: chart.symbol })) toast('Reconnecting. That order was not sent.'); }

addEventListener('keydown', (e) => {
  if (!S.match?.live || !overlay.hidden || $('#dialog').open || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea, .tvd, .pop')) return;
  const k = e.key.toLowerCase();
  if (k === 'b') order(1); else if (k === 's') order(-1); else if (k === 'c') close(); else if (/^[1-5]$/.test(k)) setQty(Number(k));
});

/** Redraws prices and the order pad. Called on every price tick. */
export function paint() {
  if (!S.match || !ui) return;
  const { view } = S.match;
  const sym = chart.symbol, px = S.prices[sym];
  for (const [s, t] of Object.entries(ui.tabs)) {
    t.px.textContent = fmtPrice(s, S.prices[s]);
    const p = view?.open[s];
    t.held.textContent = p ? pnlText(p.pnl) : '';
    t.held.className = `held num ${tone(p?.pnl ?? 0)}`;
  }
  ui.ask.textContent = fmtPrice(sym, px + 1);
  ui.bid.textContent = fmtPrice(sym, px);
  const pos = view?.open[sym];
  const locked = !S.match.live || S.down || view?.closedOut;
  ui.buy.disabled = ui.sell.disabled = locked;
  ui.close.disabled = locked || !pos;
  ui.pos.replaceChildren(...(view?.closedOut ? [h('b', { class: 'down' }, "You're closed out. Your $50,000 is gone for this match.")]
    : pos ? [h('p', {}, h('b', {}, `${pos.qty > 0 ? 'Long' : 'Short'} ${Math.abs(pos.qty)} ${sym}`), h('span', { class: 'num mute' }, `from ${fmtPrice(sym, pos.avg)}`)), h('p', { class: `big num ${tone(pos.pnl)}` }, pnlText(pos.pnl))]
      : [h('b', {}, `No ${sym} position`), h('p', { class: 'mute' }, view?.trades ? 'Buy if it goes up, sell if it goes down.' : 'Make at least one trade to be able to win.')]));
}

export function onGo(m) {
  const game = S.matches.get(m.id);
  if (!game) return;
  game.live = true;
  game.endsAt = performance.now() + m.endsIn;
  play('bell');
  drawDock();
  if (game !== S.match) return toast(`Trade! Your match against ${against(game)} has started.`);
  if (showing === 'versus') uncover();
  callout('Trade!', 'up');
  paint();
}

export function onState(m) {
  const game = S.matches.get(m.id);
  if (!game) return;
  game.view = m;
  game.endsAt = performance.now() + m.left;
  if (game === S.match && ui) drawState();
}
function drawState() {
  const game = S.match, m = game.view;
  const me = m.pnls[game.you];
  const best = Math.max(...m.pnls.filter((_, i) => i !== game.you));
  ui.mine.textContent = pnlText(me);
  ui.mine.className = `pnl ${tone(me)}`;
  for (const [i, el] of Object.entries(ui.rivals)) { el.textContent = pnlText(m.pnls[i]); el.classList.remove('up', 'down'); if (m.pnls[i]) el.classList.add(tone(m.pnls[i])); }
  ui.tug.style.transform = `scaleX(${0.5 + 0.48 * Math.tanh((me - best) / 150000)})`;
  // A lead has to clear $25 before it is called, so a flickering tie stays quiet.
  const now = me - best > 2500 && m.trades ? 1 : best - me > 2500 ? -1 : game.lead;
  if (now !== game.lead) {
    if (now > 0) { callout('You lead', 'up'); play('lead'); } else { callout('Overtaken', 'down'); play('behind'); }
    game.lead = now;
  }
  paint();
}

export function onFill(m) {
  const game = S.matches.get(m.id);
  if (!game) return;
  game.fills.push({ ...m, at: Date.now() + (feeds[game.feed] ?? feeds.main).skew });
  if (game !== S.match || !ui) return;
  const btn = m.close ? ui.close : m.side > 0 ? ui.buy : ui.sell;
  const color = m.side > 0 ? '#2ee6a6' : '#ff5c77';
  play(m.side > 0 ? 'buy' : 'sell');
  burst(btn, color);
  shake(ui.board);
  fly(btn, `${m.side > 0 ? '+' : '−'}${m.qty} @ ${fmtPrice(m.symbol, m.fill)}`, m.side > 0 ? 'up' : 'down');
}

export function onEmote({ id, from, emoji }) {
  if (S.match?.id !== id || !ui) return;
  fly(from === S.match.you ? ui.mine : ui.rivals[from], emoji, 'emo');
}

function versus() {
  const m = S.match;
  const others = m.players.filter((_, i) => i !== m.you);
  ui.count = h('span');
  cover('versus', h('div', { class: 'versus' },
    h('div', { class: 'l' }, h('span', {}, m.players[m.you].name)),
    h('div', { class: `r ${others.length > 1 ? 'many' : ''}` }, others.map((p) => h('span', {}, p.name))),
    h('div', { class: 'count', role: 'timer' }, ui.count),
    h('div', { class: 'terms' }, m.cup ? `${m.cup.label}, ${lengthText(m.minutes)}` : m.practice ? `${lengthText(m.minutes)} practice, no stake` : `${lengthText(m.minutes)}, winner gets ${money(m.prize)}`)));
  play('slam');
}

export function frame() {
  const m = S.match;
  if (!m || !ui) return;
  const now = performance.now();
  if (!m.live) {
    const s = Math.ceil((m.goAt - now) / 1000);
    const text = s > 3 ? 'VS' : String(Math.max(1, s));
    if (ui.count && ui.count.textContent !== text) {
      ui.count.textContent = text;
      if (s <= 3) { ui.count.classList.remove('hit'); void ui.count.offsetWidth; ui.count.classList.add('hit'); play('count'); }
    }
    return;
  }
  const left = m.endsAt - now, sec = Math.ceil(left / 1000);
  if (sec !== lastSecond) {
    lastSecond = sec;
    ui.time.textContent = clock(left);
    const final = sec <= 10 && sec > 0;
    document.body.classList.toggle('final', final);
    if (final) play('beat');
    if (sec === 60 && m.minutes > 1) callout('One minute');
  }
  chart.draw(m.view?.open[chart.symbol]);
}

/** How a cup match ended for you, in one line. */
function cupLine(r) {
  const me = r.players[r.you], c = r.cup;
  return c.final ? (me.won ? `You won the cup and ${money(me.payout)}.` : `You came 2nd and won ${money(me.payout)}.`) : me.won ? `You are through to the ${c.next.toLowerCase()}.` : `You are out in the ${c.label.toLowerCase()}.`;
}

export function onResult(r) {
  const seen = S.match?.id === r.id;
  dropMatch(r.id);
  if (seen) return showResult(r);
  S.results.set(r.id, r);
  const me = r.players[r.you];
  play('bell');
  toast(`Your match against ${against(r)} is over. ${r.cup ? cupLine(r) : r.refunded && !r.practice ? 'Your stake is back.' : me.won ? (r.practice ? 'You won.' : `You won ${money(me.payout)}.`) : 'You lost.'}`);
  drawDock();
}

export function showResult(r) {
  const me = r.players[r.you];
  S.results.delete(r.id);
  drawDock();
  play('bell');
  const colors = r.players.map((_, i) => (i === r.you ? '#dcff3c' : COLORS[(i < r.you ? i : i - 1) % COLORS.length]));
  const title = r.cup ? (!me.won ? (r.cup.final ? 'Runner-up' : 'Knocked out') : r.cup.final ? 'Champion' : 'Through') : r.refunded && !r.practice ? 'Refunded' : me.won ? (r.split ? 'Pot split' : 'You win') : r.refunded ? 'No trades' : 'You lost';
  const paid = h('div', { class: 'paid' });
  const note = r.cup ? `${cupLine(r)}${me.won && !r.cup.final ? ' The next match opens by itself.' : ''}` : r.practice ? 'Practice only. No money moved.'
    : r.refunded ? 'Nobody traded, so every stake went back.'
      : me.won ? `${money(r.pot)} pot, ${money(r.fee)} fee`
        : !me.trades ? 'You made no trades, so you could not win.' : `Your ${money(r.stake)} stake went to the pot.`;
  const canvas = h('canvas', { role: 'img', 'aria-label': 'P&L of each player during the match' });
  const close = () => { uncover(); if (S.match && !S.match.live) versus(); scrollTo(0, 0); }, done = () => { close(); if (r.friends) friends.end(r.friends); };
  const again = () => { close(); r.friends ? friends.again(r.friends) : r.practice ? practice(r.minutes) : joinMatch({ size: S.rules.sizes.find((n) => n >= r.size), minutes: r.minutes, stake: r.stake, start: 'now' }); };
  cover('result', h('div', { class: `result ${me.won ? 'won' : ''}` },
    h('h1', {}, title), paid, h('p', { class: 'mute' }, note), canvas,
    h('table', {}, h('tr', {}, ['', 'Player', 'P&L', 'Paid'].map((t) => h('th', {}, t))), r.players.map((p, i) => ({ ...p, i })).sort((a, b) => a.place - b.place).map((p) => h('tr', {},
      h('td', { class: 'num' }, p.place), h('td', {}, h('span', { class: 'swatch', style: `background:${colors[p.i]}` }), h('b', {}, p.i === r.you ? 'You' : p.name), !p.trades && h('span', { class: 'mute' }, ' (no trades)')),
      h('td', { class: `num ${tone(p.pnl)}` }, pnlText(p.pnl)), h('td', { class: 'num' }, r.practice || (r.cup && !r.cup.final) ? '—' : money(p.payout))))),
    h('div', { class: 'acts' }, r.cup ? h('a', { class: 'btn volt', href: `#/cups/${r.cup.id}`, onclick: close }, 'See the bracket') : h('button', { class: 'btn volt', onclick: again }, r.practice ? 'Practice again' : `Play again for ${money(r.stake)}`), h('button', { class: 'btn', onclick: done }, S.match ? 'Back to your match' : location.hash.startsWith('#/games') ? 'Back to all games' : location.hash.startsWith('#/chart') ? 'Back to your chart' : /^#\/c(ups|ompete)/.test(location.hash) ? 'Close' : 'Back to lobby'))));
  overlay.scrollTop = 0;
  drawRace(canvas, r.players, colors);
  const shown = r.practice || (r.cup && !me.payout); // no money in it: show the P&L
  if (me.won) { countUp(paid, shown ? me.pnl : me.payout, shown ? pnlText : money); setTimeout(() => play('win'), 250); confetti(); }
  else { paid.textContent = shown ? pnlText(me.pnl) : r.cup ? money(me.payout) : r.refunded ? `${money(me.payout)} back` : money(-r.stake); play('lose'); }
}
