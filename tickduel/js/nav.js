import { $ } from './dom.js';
import { S } from './state.js';
import { enterWatch, exitWatch } from './watch.js';
import { renderGames } from './games.js';
import { openInvite } from './friends.js';
import { enterStudio, exitStudio } from './studio.js';

/** Shows the page the address asks for: #/ lobby, #/games, #/watch/<id>, #/chart. A running match of your own always comes first. */
export function showPage() {
  const [, page = '', id] = location.hash.split('/');
  const view = S.match ? 'match' : page === 'games' ? 'games' : page === 'watch' && id ? 'watch' : page === 'chart' ? 'chart' : 'lobby';
  const changed = $(`#${view}`).hidden;
  for (const v of ['lobby', 'games', 'watch', 'chart', 'match']) $(`#${v}`).hidden = v !== view;
  for (const a of document.querySelectorAll('.nav a')) {
    if (a.dataset.page === (view === 'watch' ? 'games' : view)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (view === 'watch') enterWatch(id); else exitWatch();
  if (view === 'chart') enterStudio(); else exitStudio();
  if (view === 'games') renderGames();
  if (page === 'join' && id && !S.match) openInvite(id);
  if (changed) scrollTo(0, 0);
}
addEventListener('hashchange', showPage);
