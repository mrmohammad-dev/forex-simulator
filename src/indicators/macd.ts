import { ema } from './ema';
import type { Series } from './sma';

export interface MacdResult {
  macd: Series;
  signal: Series;
  histogram: Series;
}

/** MACD line = EMA(fast) − EMA(slow); signal = EMA of the MACD line; histogram = macd − signal. */
export function macd(values: number[], fast = 12, slow = 26, signalPeriod = 9): MacdResult {
  const n = values.length;
  const macdLine: Series = new Array(n).fill(null);
  const signal: Series = new Array(n).fill(null);
  const histogram: Series = new Array(n).fill(null);
  if (fast >= slow) return { macd: macdLine, signal, histogram };
  const f = ema(values, fast);
  const s = ema(values, slow);
  const firstIdx = slow - 1;
  for (let i = firstIdx; i < n; i++) {
    const a = f[i];
    const b = s[i];
    if (a !== null && a !== undefined && b !== null && b !== undefined) macdLine[i] = a - b;
  }
  const defined = macdLine.slice(firstIdx).map((v) => v as number);
  const sig = ema(defined, signalPeriod);
  for (let j = 0; j < sig.length; j++) {
    const v = sig[j];
    const m = macdLine[firstIdx + j];
    if (v !== null && v !== undefined) {
      signal[firstIdx + j] = v;
      if (m !== null && m !== undefined) histogram[firstIdx + j] = m - v;
    }
  }
  return { macd: macdLine, signal, histogram };
}
