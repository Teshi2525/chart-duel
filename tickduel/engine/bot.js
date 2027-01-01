import { SYMBOLS } from './instruments.js';

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** Practice opponent. Sees the same prices and uses the same order rules as a person. */
export function botTurn(player, prices, now) {
  if (now < (player.nextMove ?? 0)) return;
  player.nextMove = now + 2500 + Math.random() * 8000;
  const open = Object.entries(player.account.positions).find(([, p]) => p.qty);
  if (open) {
    if (Math.random() < 0.55) player.account.flatten(open[0], prices[open[0]]);
    return;
  }
  const symbol = Math.random() < 0.6 ? 'NAS100' : pick(SYMBOLS);
  player.account.order(symbol, pick([1, -1]), 1 + Math.floor(Math.random() * 3), prices[symbol]);
}
