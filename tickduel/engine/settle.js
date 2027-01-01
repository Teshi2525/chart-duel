import { RULES } from './instruments.js';

/** players: [{ id, pnl, trades }]. Returns cents paid to each player. */
export function settle(players, stake) {
  const pot = stake * players.length;
  const eligible = players.filter((p) => p.trades > 0);
  if (!eligible.length) {
    return { pot, fee: 0, refunded: true, winners: [], payouts: new Map(players.map((p) => [p.id, stake])) };
  }
  const best = Math.max(...eligible.map((p) => p.pnl));
  const winners = eligible.filter((p) => p.pnl === best).map((p) => p.id);
  const each = Math.floor((pot - Math.round(pot * RULES.feeRate)) / winners.length);
  const payouts = new Map(players.map((p) => [p.id, winners.includes(p.id) ? each : 0]));
  return { pot, fee: pot - each * winners.length, refunded: false, winners, payouts };
}
