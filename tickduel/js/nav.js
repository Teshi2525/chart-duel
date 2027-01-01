import { $ } from './dom.js';
import { S } from './state.js';
import { enterWatch, exitWatch } from './watch.js';
import { enterMatch, exitMatch } from './match.js';
import { renderGames } from './games.js';
import { openInvite } from './friends.js';
import { enterStudio, exitStudio } from './studio.js';
import { enterCompete } from './compete.js';
import { drawDock } from './dock.js';

let last = '#/';
/** Shows the page the address asks for: #/ lobby, #/games, #/watch/<id>, #/match/<id>, #/compete, #/cups/<id>, #/chart. */
export function showPage() {
  const [, page = '', id] = location.hash.split('/');
  const own = (page === 'match' || page === 'watch') && S.matches.has(id);
  const view = own ? 'match' : page === 'games' ? 'games' : page === 'watch' && id ? 'watch' : page === 'chart' ? 'chart' : page === 'compete' || page === 'cups' ? 'compete' : 'lobby';
  const changed = $(`#${view}`).hidden;
  for (const v of ['lobby', 'games', 'compete', 'watch', 'chart', 'match']) $(`#${v}`).hidden = v !== view;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.dataset.page === (view === 'watch' ? 'games' : view)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (own) { enterMatch(id); S.match.back ??= last; } else { exitMatch(); last = ['games', 'chart', 'compete'].includes(view) ? location.hash : '#/'; }
  if (view === 'watch') enterWatch(id); else exitWatch();
  if (view === 'chart') enterStudio(); else exitStudio();
  if (view === 'games') renderGames();
  if (view === 'compete') enterCompete(page, id);
  if (page === 'join' && id) openInvite(id);
  drawDock();
  if (changed) scrollTo(0, 0);
}
addEventListener('hashchange', showPage);
