// Prices are whole numbers of ticks and money is whole cents, so P&L is always exact.
export const INSTRUMENTS = {
  NQ: { name: 'Nasdaq 100', tick: 0.25, decimals: 2, tickCents: 500, start: 100000, vol: 3.2, depth: 14 },
  ES: { name: 'S&P 500', tick: 0.25, decimals: 2, tickCents: 1250, start: 27200, vol: 1.1, depth: 32 },
  GC: { name: 'Gold', tick: 0.1, decimals: 1, tickCents: 1000, start: 42000, vol: 1.5, depth: 6 },
  CL: { name: 'Crude oil', tick: 0.01, decimals: 2, tickCents: 1000, start: 7000, vol: 1.1, depth: 9 },
};
export const SYMBOLS = Object.keys(INSTRUMENTS);

export const RULES = {
  sizes: [2, 4, 6],
  minutes: [0.5, 1, 5, 10, 15, 30, 60],
  practiceMinutes: [1, 5, 15],
  starts: ['now', 'tokyo', 'london', 'newyork'],
  minStake: 10_00,
  maxStake: 50_000_00,
  startingEquity: 50_000_00,
  maxContracts: 5,
  maxSeats: 6, // matches and waiting seats one person can have at once, practice included
  cupSizes: [4, 8, 16],
  cupMinutes: [0.5, 1, 5, 10],
  cupSecond: 0.3, // the runner-up's part of the prize money
  cupBreakMs: 10_000, // between rounds
  weekPrizes: [10_000_00, 5_000_00, 2_500_00],
  feeRate: 0.05,
  countdownMs: 6000,
  watchDelayMs: 30_000, // spectators see trades this late, so nobody can pass a rival's trades to a player
  emotes: ['🔥', '😂', '😱', '🫡', '💀', '👏'],
};
