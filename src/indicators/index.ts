import type { IndicatorSettings } from '../types';

export { sma } from './sma';
export type { Series } from './sma';
export { ema } from './ema';
export { rsi } from './rsi';
export { macd } from './macd';
export type { MacdResult } from './macd';
export { bollinger } from './bollinger';
export type { BollingerResult } from './bollinger';

export const DEFAULT_INDICATORS: IndicatorSettings = {
  sma: { enabled: false, period: 20 },
  ema: { enabled: false, period: 50 },
  bb: { enabled: false, period: 20, mult: 2 },
  rsi: { enabled: false, period: 14 },
  macd: { enabled: false, fast: 12, slow: 26, signal: 9 },
};

function int(v: unknown, def: number, min: number, max: number): number {
  const n = typeof v === 'number' ? Math.round(v) : NaN;
  return Number.isFinite(n) && n >= min && n <= max ? n : def;
}

/** Merge unknown/stored data into valid indicator settings (clamps periods to sane ranges). */
export function sanitizeIndicators(raw: unknown): IndicatorSettings {
  const d = DEFAULT_INDICATORS;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof IndicatorSettings, Record<string, unknown>>>;
  const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
  const mult = typeof r.bb?.mult === 'number' && r.bb.mult > 0 && r.bb.mult <= 10 ? r.bb.mult : d.bb.mult;
  let fast = int(r.macd?.fast, d.macd.fast, 2, 100);
  let slow = int(r.macd?.slow, d.macd.slow, 3, 200);
  if (fast >= slow) {
    fast = d.macd.fast;
    slow = d.macd.slow;
  }
  return {
    sma: { enabled: bool(r.sma?.enabled, d.sma.enabled), period: int(r.sma?.period, d.sma.period, 2, 500) },
    ema: { enabled: bool(r.ema?.enabled, d.ema.enabled), period: int(r.ema?.period, d.ema.period, 2, 500) },
    bb: { enabled: bool(r.bb?.enabled, d.bb.enabled), period: int(r.bb?.period, d.bb.period, 2, 500), mult },
    rsi: { enabled: bool(r.rsi?.enabled, d.rsi.enabled), period: int(r.rsi?.period, d.rsi.period, 2, 200) },
    macd: { enabled: bool(r.macd?.enabled, d.macd.enabled), fast, slow, signal: int(r.macd?.signal, d.macd.signal, 2, 100) },
  };
}
