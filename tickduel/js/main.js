import { $, toast } from './dom.js';
import { S, applyPrices } from './state.js';
import { connect } from './net.js';
import { play, soundOn, toggleSound } from './sound.js';
import { renderAccount } from './account.js';
import { renderSlip, renderFloor, renderLeaders, renderTape, tickOpens } from './lobby.js';
import { startMatch, onGo, onState, onFill, onEmote, onResult, paint, frame, leaveMatch } from './match.js';
import { showPage } from './nav.js';
import { renderGames, tickGames } from './games.js';
import { onWatch, onWatchState, onWatchResult, onWatchGone, paintWatch, watchFrame } from './watch.js';
import { drawHero } from './chart.js';
import { studioFrame, paintStudio } from './studio.js';
import { loadPrefs } from './prefs.js';
import { calm } from './fx.js';

let wins = null;
let awaitingSeat = false;

const on = {
  hello(m) {
    Object.assign(S, { rules: m.rules, inst: m.instruments, candles: m.candles, user: m.user, skew: m.now - Date.now() });
    for (const [s, c] of Object.entries(m.candles)) S.prices[s] = c.at(-1)[4];
    // If the server still has our seat it says so right after the lobby message.
    awaitingSeat = true;
    setTimeout(() => {
      if (!awaitingSeat) return;
      awaitingSeat = false;
      if (S.match) { leaveMatch(); toast('That match ended while you were away. Your balance is up to date.'); }
      if (S.waiting) S.waiting = null;
      renderSlip();
    }, 1200);
    renderAccount(); renderTape(); renderSlip(); showPage(); loadPrefs();
  },
  lobby(m) {
    S.lobby = m;
    const sig = m.wins[0] ? `${m.wins[0].ended}${m.wins[0].name}` : '';
    if (sig !== wins) { wins = sig; renderLeaders(); }
    renderFloor(); renderGames(); tickOpens();
  },
  px(m) { applyPrices(m); if (S.match) paint(); else { renderTape(); paintWatch(); paintStudio(); } },
  user(m) { S.user = m.user; renderAccount(); },
  waiting(m) {
    awaitingSeat = false;
    if (S.waiting && m.room.players.length > S.waiting.players.length) play('lead');
    S.waiting = m.room; renderSlip(); renderFloor(); renderGames();
  },
  left(m) { S.waiting = null; renderSlip(); renderFloor(); renderGames(); toast(m.reason ?? 'Seat given up. Your stake is back in your balance.'); },
  match(m) { awaitingSeat = false; $('#dialog').close(); startMatch(m); },
  go: onGo, state: onState, fill: onFill, emote: onEmote,
  result(m) { onResult(m); S.waiting = null; renderSlip(); renderFloor(); renderTape(); },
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
setInterval(() => { tickOpens(); tickGames(); }, 1000);

let heroAt = 0;
(function loop(t) {
  if (S.match) frame();
  else if (!$('#watch').hidden) watchFrame();
  else if (!$('#chart').hidden) studioFrame();
  else if (!document.hidden && !$('#lobby').hidden && $('#overlay').hidden && t - heroAt > (calm ? 1000 : 30)) { heroAt = t; drawHero($('#hero-line')); }
  requestAnimationFrame(loop);
})(0);
