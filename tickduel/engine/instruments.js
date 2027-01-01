// Prices are whole numbers of ticks and money is whole cents, so P&L is always exact.
// coin: its name at the price source (server/live.js). unit: what one contract stands for, so that tick * unit = tickCents.
export const INSTRUMENTS = {
  NAS100: { name: 'Nasdaq 100', tick: 0.5, decimals: 1, tickCents: 1000, coin: 'xyz:XYZ100', unit: '$20 a point' },
  BTC: { name: 'Bitcoin', tick: 0.5, decimals: 1, tickCents: 250, coin: 'BTC', unit: '5 BTC' },
  ETH: { name: 'Ethereum', tick: 0.05, decimals: 2, tickCents: 750, coin: 'ETH', unit: '150 ETH' },
  SOL: { name: 'Solana', tick: 0.001, decimals: 3, tickCents: 400, coin: 'SOL', unit: '4,000 SOL' },
};
/** Markets from before live prices. Only needed to show old trades. */
export const RETIRED = {
  NQ: { tick: 0.25, decimals: 2 }, ES: { tick: 0.25, decimals: 2 }, GC: { tick: 0.1, decimals: 1 }, CL: { tick: 0.01, decimals: 2 },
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
