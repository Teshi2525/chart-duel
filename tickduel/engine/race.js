/** The leaderboard and the weekly race. Used by the server and by the version without one. */
const DAY = 86_400_000;
export const WEEK = 7 * DAY;
export const dayStart = (now) => Math.floor(now / DAY) * DAY;
/** Monday 00:00 UTC. */
export const weekStart = (now) => { const d = dayStart(now); return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; };
const SAME_RIVAL = 3; // points you can take from one player in a day, so two friends can't farm each other

/** games, oldest first: [{ ended, stake, refunded, players: [{ name, payout, won }] }]. A win gives a point for every player you beat. */
export function standings(games) {
  const table = new Map(), beaten = new Map();
  for (const g of games) {
    for (const p of g.players) {
      if (!table.has(p.name)) table.set(p.name, { name: p.name, points: 0, played: 0, won: 0, net: 0 });
      const t = table.get(p.name);
      t.played++; t.won += Number(p.won); t.net += p.payout - g.stake;
      if (!p.won) continue;
      for (const q of g.players) {
        if (q.won) continue;
        const key = `${dayStart(g.ended)}|${p.name}|${q.name}`, n = beaten.get(key) ?? 0;
        if (n < SAME_RIVAL) { beaten.set(key, n + 1); t.points++; }
      }
    }
  }
  return [...table.values()];
}
const byNet = (a, b) => b.net - a.net || b.won - a.won || (a.name < b.name ? -1 : 1);
export const byPoints = (a, b) => b.points - a.points || byNet(a, b);

/** The first 50 places, and your own wherever it is. */
const cut = (rows, me) => { const placed = rows.map((r, i) => ({ ...r, place: i + 1 })); return { rows: placed.slice(0, 50), me: placed.find((r) => r.name === me) ?? null, total: placed.length }; };

/** week: this week's games. all: [{ name, played, won, net }]. last: who won prizes last week. */
export function makeBoard({ week, all, last, me, now }) {
  return {
    week: cut(standings(week).sort(byPoints), me),
    today: cut(standings(week.filter((g) => g.ended >= dayStart(now))).sort(byNet), me),
    all: cut([...all].sort(byNet), me),
    endsIn: weekStart(now) + WEEK - now, last,
  };
}
export const weekWinners = (games, prizes) => standings(games).filter((r) => r.points > 0).sort(byPoints).slice(0, prizes.length).map((r, i) => ({ name: r.name, points: r.points, place: i + 1, amount: prizes[i] }));
