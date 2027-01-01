// Indicator maths. Every function takes and returns whole lists, oldest first,
// with NaN where there isn't enough history yet.
// This is also copied into the sandbox that runs uploaded indicators, so it
// must not use anything from outside makeTA.
function makeTA() {
  const map = (list, fn) => Array.from(list, fn);

  function sma(source, length) {
    let sum = 0, valid = 0;
    return map(source, (value, i) => {
      if (Number.isFinite(value)) { sum += value; valid++; }
      const old = source[i - length];
      if (i >= length && Number.isFinite(old)) { sum -= old; valid--; }
      return valid === length ? sum / length : NaN;
    });
  }
  // Shared by ema and rma: starts from a simple average, then smooths.
  function smooth(source, length, k) {
    let value = NaN, sum = 0, seen = 0;
    return map(source, (x) => {
      if (!Number.isFinite(x)) return value;
      if (seen < length) {
        sum += x;
        if (++seen === length) value = sum / length;
      } else value += (x - value) * k;
      return value;
    });
  }
  const ema = (source, length) => smooth(source, length, 2 / (length + 1));
  const rma = (source, length) => smooth(source, length, 1 / length);

  function rolling(source, length, fn) {
    return map(source, (_, i) => (i < length - 1 ? NaN : fn(source.slice(i - length + 1, i + 1))));
  }
  const wma = (source, length) => rolling(source, length, (w) =>
    w.reduce((sum, x, i) => sum + x * (i + 1), 0) / ((length * (length + 1)) / 2));
  const highest = (source, length) => rolling(source, length, (w) => Math.max(...w));
  const lowest = (source, length) => rolling(source, length, (w) => Math.min(...w));
  const sum = (source, length) => map(sma(source, length), (x) => x * length);
  const stdev = (source, length) => rolling(source, length, (w) => {
    const mean = w.reduce((a, b) => a + b, 0) / length;
    return Math.sqrt(w.reduce((a, b) => a + (b - mean) ** 2, 0) / length);
  });
  const change = (source, length = 1) => map(source, (x, i) => (i < length ? NaN : x - source[i - length]));

  const tr = (high, low, close) => map(high, (h, i) => (i === 0 ? h - low[i]
    : Math.max(h - low[i], Math.abs(h - close[i - 1]), Math.abs(low[i] - close[i - 1]))));
  const atr = (high, low, close, length) => rma(tr(high, low, close), length);

  function rsi(source, length) {
    const moves = change(source);
    const up = rma(map(moves, (x) => Math.max(x, 0)), length);
    const down = rma(map(moves, (x) => Math.max(-x, 0)), length);
    return map(up, (u, i) => (down[i] === 0 ? 100 : 100 - 100 / (1 + u / down[i])));
  }
  function macd(source, fast, slow, signalLength) {
    const slowLine = ema(source, slow);
    const line = map(ema(source, fast), (x, i) => x - slowLine[i]);
    const signal = ema(line, signalLength);
    return { macd: line, signal, histogram: map(line, (x, i) => x - signal[i]) };
  }
  const crossover = (a, b) => map(a, (x, i) => i > 0 && x > b[i] && a[i - 1] <= b[i - 1]);
  const crossunder = (a, b) => map(a, (x, i) => i > 0 && x < b[i] && a[i - 1] >= b[i - 1]);

  return { sma, ema, rma, wma, highest, lowest, sum, stdev, change, tr, atr, rsi, macd, crossover, crossunder };
}
const TA = makeTA();
