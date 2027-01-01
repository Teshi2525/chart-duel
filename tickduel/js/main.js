import { $, toast } from './dom.js';
import { S, applyPrices, setFeed } from './state.js';
import { connect } from './net.js';
import { play, soundOn, toggleSound } from './sound.js';
import { renderAccount } from './account.js';
import { renderSlip, renderFloor, renderLeaders, renderTape, tickOpens } from './lobby.js';
import { onMatch, onGo, onState, onFill, onEmote, onResult, paint, frame, dropMatch } from './match.js';
import { showPage } from './nav.js';
import { drawDock, tickDock } from './dock.js';
import { renderGames, tickGames } from './games.js';
import { renderCompete, tickCompete, onCup, onPrize } from './compete.js';
import { onWatch, onWatchState, onWatchResult, onWatchGone, paintWatch, watchFrame } from './watch.js';
import { drawHero } from './chart.js';
import { studioFrame, paintStudio } from './studio.js';
import { loadPrefs } from './prefs.js';
import { calm } from './fx.js';

let wins = null;
const drawSeats = () => { renderSlip(); renderFloor(); renderGames(); drawDock(); };

const on = {
  hello(m) {
    Object.assign(S, { rules: m.rules, inst: m.instruments, old: m.retired ?? {}, user: m.user });
    setFeed('main', m);
    renderAccount(); renderTape(); renderSlip(); showPage(); loadPrefs();
  },
  lobby(m) {
    S.lobby = m;
    S.lobbyAt = performance.now();
    const sig = m.wins[0] ? `${m.wins[0].ended}${m.wins[0].name}` : '';
    if (sig !== wins) { wins = sig; renderLeaders(); }
    renderFloor(); renderGames(); renderCompete(); drawDock(); tickOpens();
  },
  feed(m) { setFeed(m.feed, m); },
  px(m) {
    applyPrices(m);
    if ((m.feed ?? 'main') !== S.feed) return;
    if (!!m.down !== S.down) { S.down = !!m.down; toast(S.down ? 'Live prices are paused. Waiting for them to come back.' : 'Live prices are back.'); }
    if (S.match) paint(); else { renderTape(); paintWatch(); paintStudio(); }
  },
  user(m) { S.user = m.user; renderAccount(); },
  cup: onCup, prize: onPrize,
  /** Every seat you have, sent after each connect. Anything else this page still shows is over. */
  seats(m) {
    const gone = [...S.matches.values()].filter((x) => x.feed === 'main' && !m.matches.some((y) => y.id === x.id));
    for (const x of gone) dropMatch(x.id);
    if (gone.length) toast('A match ended while you were away. Your balance is up to date.');
    for (const [id, r] of S.rooms) if (!r.feed) S.rooms.delete(id);
    for (const r of m.rooms) S.rooms.set(r.id, r);
    for (const x of m.matches) onMatch({ ...x, resumed: true });
    drawSeats();
  },
  waiting({ room }) {
    const old = S.rooms.get(room.id);
    if (!old) S.adding = false; else if (room.players.length > old.players.length) play('lead');
    S.rooms.set(room.id, room);
    drawSeats();
  },
  left(m) { S.rooms.delete(m.id); if (S.matches.has(m.id)) dropMatch(m.id); drawSeats(); toast(m.reason ?? 'Seat given up. Your stake is back in your balance.'); },
  match(m) { onMatch(m); drawSeats(); },
  go: onGo, state: onState, fill: onFill, emote: onEmote,
  result(m) { onResult(m); renderSlip(); renderFloor(); renderTape(); },
  watch: onWatch, watchState: onWatchState, watchResult: onWatchResult, watchGone: onWatchGone,
  error(m) { toast(m.error); },
  offline() { toast('Connection lost. Reconnecting…'); },
};
connect((m) => on[m.t]?.(m));

const SPEAKER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/>';
const sound = $('#sound');
function drawSound() {
  sound.innerHTML = `${SPEAKER}${soundOn() ? '<path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12"/>' : '<path d="M17 9.5l5 5M22 9.5l-5 5"/>'}</svg>`;
  sound.setAttribute('aria-pressed', String(soundOn()));
}
sound.onclick = () => { toggleSound(); drawSound(); };
drawSound();
renderAccount();
setInterval(() => { tickOpens(); tickGames(); tickDock(); tickCompete(); }, 500);

let heroAt = 0;
(function loop(t) {
  if (S.match) frame();
  else if (!$('#watch').hidden) watchFrame();
  else if (!$('#chart').hidden) studioFrame();
  else if (!document.hidden && !$('#lobby').hidden && $('#overlay').hidden && t - heroAt > (calm ? 1000 : 30)) { heroAt = t; drawHero($('#hero-line')); }
  requestAnimationFrame(loop);
})(0);
