import { describe, expect, it } from 'vitest';
import { bollinger, ema, macd, rsi, sma, sanitizeIndicators, DEFAULT_INDICATORS } from './index';

describe('SMA', () => {
  it('averages the trailing window', () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(sma([1, 2], 3)).toEqual([null, null]);
    expect(sma([5], 1)).toEqual([5]);
  });
});

describe('EMA', () => {
  it('is seeded with the SMA and then smoothed', () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    const out = ema([10, 10, 10, 20], 2); // k = 2/3
    expect(out[1]).toBe(10);
    expect(out[3]).toBeCloseTo(20 * (2 / 3) + 10 * (1 / 3), 9);
  });
});

describe('RSI', () => {
  it('is 100 for a steadily rising series and 0 for a falling one', () => {
    const up = rsi([1, 2, 3, 4, 5, 6, 7, 8], 3);
    expect(up.slice(0, 3)).toEqual([null, null, null]);
    expect(up[3]).toBe(100);
    expect(up[7]).toBe(100);
    const down = rsi([8, 7, 6, 5, 4, 3, 2, 1], 3);
    expect(down[3]).toBe(0);
  });
  it('is 50 for balanced gains and losses and stays within 0..100', () => {
    const alt = rsi([1, 2, 1, 2, 1, 2, 1, 2, 1], 2);
    for (const v of alt) if (v !== null) expect(v >= 0 && v <= 100).toBe(true);
    expect(rsi([5, 5, 5, 5, 5], 2)[2]).toBe(50);
  });
});

describe('MACD', () => {
  it('is zero for a constant series', () => {
    const r = macd(new Array(60).fill(1.1), 12, 26, 9);
    expect(r.macd[24]).toBeNull();
    expect(r.macd[25]).toBeCloseTo(0, 10);
    expect(r.signal[32]).toBeNull();
    expect(r.signal[33]).toBeCloseTo(0, 10);
    expect(r.histogram[59]).toBeCloseTo(0, 10);
  });
  it('turns positive in an uptrend with histogram = macd - signal', () => {
    const values = Array.from({ length: 80 }, (_, i) => 1 + i * 0.01);
    const r = macd(values);
    const last = values.length - 1;
    expect((r.macd[last] as number) > 0).toBe(true);
    expect(r.histogram[last]).toBeCloseTo((r.macd[last] as number) - (r.signal[last] as number), 12);
    expect(r.macd).toHaveLength(80);
  });
});

describe('Bollinger Bands', () => {
  it('collapses to the SMA for flat prices', () => {
    const b = bollinger([2, 2, 2, 2, 2], 5, 2);
    expect(b.middle[4]).toBe(2);
    expect(b.upper[4]).toBe(2);
    expect(b.lower[4]).toBe(2);
  });
  it('uses the population standard deviation', () => {
    const b = bollinger([1, 2, 3, 4, 5], 5, 2);
    expect(b.middle[4]).toBe(3);
    expect(b.upper[4]).toBeCloseTo(3 + 2 * Math.SQRT2, 9);
    expect(b.lower[4]).toBeCloseTo(3 - 2 * Math.SQRT2, 9);
    expect(b.middle[3]).toBeNull();
  });
});

describe('sanitizeIndicators', () => {
  it('returns defaults for garbage and clamps invalid periods', () => {
    expect(sanitizeIndicators(null)).toEqual(DEFAULT_INDICATORS);
    const s = sanitizeIndicators({ sma: { enabled: true, period: -5 }, macd: { fast: 30, slow: 10 } });
    expect(s.sma.enabled).toBe(true);
    expect(s.sma.period).toBe(DEFAULT_INDICATORS.sma.period);
    expect(s.macd.fast).toBe(12);
    expect(s.macd.slow).toBe(26);
  });
});
