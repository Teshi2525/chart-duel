// The Leaderboard page: your records, and where you stand among the bots.
const { stats } = Wallet.read();
const awards = [
  ["Passed", stats.wins],
  ["Streak", stats.streak],
  ["Best streak", stats.bestStreak],
  ["Best result", stats.bestPercent == null ? "None" : `${stats.bestPercent > 0 ? "+" : ""}${stats.bestPercent.toFixed(1)}%`],
  ["Rating", stats.rating],
];
document.getElementById("awards").append(...awards.map(([name, value]) => {
  const award = document.createElement("p");
  const number = document.createElement("strong");
  number.textContent = value;
  award.append(number, ` ${name}`);
  return award;
}));
document.getElementById("standings").append(...standings().map((row) => {
  const line = document.createElement("tr");
  if (row.you) line.className = "you";
  for (const text of [row.place, `${row.name} (${row.you ? "you" : "bot"})`, row.rating]) line.insertCell().textContent = text;
  if (row.you && !Profile.data.hidden) line.cells[1].append(" ", ...wornBadges());
  return line;
}));
