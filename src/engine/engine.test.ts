import { describe, expect, it } from 'vitest';
import { Rng } from './rng';
import { ALL_SYMBOLS, SPECS, searchSymbols } from './instruments';
import { generateHistory } from './history';
import {
  TIER_RESOLUTIONS,
  applyTick,
  buildSeries,
  bucketStart,
  compactTiers,
  currentCandle,
  makeTier,
  pushToTier,
  tierEnd,
  validateSymbolCandles,
  type SymbolCandles,
} from './candles';
import { MarketSimulator } from './simulator';
import { sessionMultiplier } from './model';
import { formatMoney, roundMoney, splitPrice } from '../utils/format';
import { dayOfWeekMon0 } from '../utils/time';

const NOW = Date.UTC(2026, 11, 9, 10, 30, 15) / 1000;

describe('seeded RNG', () => {
  it('is reproducible and seed dependent', () => {
    const a = new Rng(42);
    const b = new Rng(42);
    const c = new Rng(43);
    const sa = Array.from({ length: 5 }, () => a.next());
    const sb = Array.from({ length: 5 }, () => b.next());
    const sc = Array.from({ length: 5 }, () => c.next());
    expect(sa).toEqual(sb);
    expect(sa).not.toEqual(sc);
    for (const v of sa) expect(v >= 0 && v < 1).toBe(true);
  });
  it('produces approximately standard normal samples', () => {
    const r = new Rng(7);
    const n = 20000;
    let sum = 0;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      const g = r.gaussian();
      sum += g;
      sq += g * g;
    }
    expect(Math.abs(sum / n)).toBeLessThan(0.03);
    expect(Math.abs(sq / n - 1)).toBeLessThan(0.05);
  });
  it('can save and restore its state', () => {
    const a = new Rng(99);
    a.gaussian();
    const st = a.getState();
    const expected = [a.gaussian(), a.next(), a.gaussian()];
    const b = new Rng(1);
    b.setState(st);
    expect([b.gaussian(), b.next(), b.gaussian()]).toEqual(expected);
  });
});

describe('instruments', () => {
  it('defines the ten required pairs with correct pip sizes', () => {
    expect(ALL_SYMBOLS).toEqual([
      'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'USDCAD', 'AUDUSD', 'NZDUSD', 'EURGBP', 'EURJPY', 'GBPJPY',
    ]);
    for (const s of ALL_SYMBOLS) {
      const spec = SPECS[s]!;
      expect(spec.pipSize).toBe(s.endsWith('JPY') ? 0.01 : 0.0001);
      expect(spec.digits).toBe(s.endsWith('JPY') ? 3 : 5);
    }
  });
  it('derives cross anchors from the majors', () => {
    expect(SPECS.EURJPY!.startPrice).toBeCloseTo(SPECS.EURUSD!.startPrice * SPECS.USDJPY!.startPrice, 2);
    expect(SPECS.EURGBP!.startPrice).toBeCloseTo(SPECS.EURUSD!.startPrice / SPECS.GBPUSD!.startPrice, 4);
  });
  it('searches by symbol, currency code and name', () => {
    expect(searchSymbols('eur/usd')).toEqual(['EURUSD']);
    expect(searchSymbols('jpy')).toEqual(['USDJPY', 'EURJPY', 'GBPJPY']);
    expect(searchSymbols('swiss')).toEqual(['USDCHF']);
    expect(searchSymbols('')).toHaveLength(10);
    expect(searchSymbols('zzz')).toEqual([]);
  });
});

describe('history generation', () => {
  const h1 = generateHistory(12345, NOW);
  it('is deterministic for a seed and differs for another', () => {
    const h2 = generateHistory(12345, NOW);
    const h3 = generateHistory(54321, NOW);
    const last = (h: typeof h1) => h.candles.EURUSD!.tiers[3]!.c.slice(-5);
    expect(last(h1)).toEqual(last(h2));
    expect(last(h1)).not.toEqual(last(h3));
  });
  it('produces contiguous, aligned tiers that end at the start of live simulation', () => {
    for (const sym of ALL_SYMBOLS) {
      const sc = h1.candles[sym]!;
      expect(validateSymbolCandles(sc)).toBe(true);
      expect(tierEnd(sc.tiers[3]!)).toBe(h1.endTime);
    }
    expect(h1.endTime % 60).toBe(0);
    const t = h1.candles.EURUSD!.tiers;
    expect(t.map((x) => x.res)).toEqual(TIER_RESOLUTIONS);
    expect(t[3]!.o.length).toBeGreaterThan(5000);
    expect(t[3]!.o.length).toBeLessThanOrEqual(7200);
    expect(t[0]!.o.length).toBe(3300);
  });
  it('generates valid OHLC candles at plausible price levels', () => {
    for (const sym of ALL_SYMBOLS) {
      const spec = SPECS[sym]!;
      for (const tier of h1.candles[sym]!.tiers) {
        for (let i = 0; i < tier.o.length; i += 37) {
          const o = tier.o[i]!, h = tier.h[i]!, l = tier.l[i]!, c = tier.c[i]!;
          expect(h >= Math.max(o, c)).toBe(true);
          expect(l <= Math.min(o, c)).toBe(true);
          expect(l > 0).toBe(true);
          expect(c > spec.startPrice * 0.6 && c < spec.startPrice * 1.6).toBe(true);
          expect(Number.isFinite(h)).toBe(true);
        }
      }
    }
  });
  it('each candle opens where the previous one closed', () => {
    const tier = h1.candles.GBPUSD!.tiers[3]!;
    for (let i = 1; i < tier.o.length; i += 11) expect(tier.o[i]).toBe(tier.c[i - 1]);
  });
  it('keeps cross pairs consistent with the majors', () => {
    const e = h1.candles.EURUSD!.tiers[3]!;
    const j = h1.candles.USDJPY!.tiers[3]!;
    const x = h1.candles.EURJPY!.tiers[3]!;
    const g = h1.candles.GBPUSD!.tiers[3]!;
    const r = h1.candles.EURGBP!.tiers[3]!;
    for (let i = 0; i < e.c.length; i += 97) {
      expect(Math.abs(x.c[i]! / (e.c[i]! * j.c[i]!) - 1)).toBeLessThan(1e-4);
      expect(Math.abs(r.c[i]! / (e.c[i]! / g.c[i]!) - 1)).toBeLessThan(1e-4);
    }
  });
  it('has realistic daily ranges (tens of pips on EURUSD)', () => {
    const d1 = buildSeries(h1.candles.EURUSD!, 86400);
    const recent = d1.slice(-200, -1);
    const avg = recent.reduce((a, c) => a + (c.high - c.low) / 0.0001, 0) / recent.length;
    expect(avg > 25 && avg < 160).toBe(true);
  });
});

describe('timeframe aggregation', () => {
  const hist = generateHistory(2024, NOW);
  const sc = hist.candles.EURUSD!;
  it('aligns buckets to the timeframe (weeks start on Monday UTC)', () => {
    expect(bucketStart(NOW, 3600) % 3600).toBe(0);
    expect(bucketStart(NOW, 14400) % 14400).toBe(0);
    const wk = bucketStart(NOW, 604800);
    expect(dayOfWeekMon0(wk)).toBe(0);
    expect(wk).toBeLessThanOrEqual(NOW);
  });
  it('builds every timeframe from the same base data', () => {
    const m5 = buildSeries(sc, 300);
    const m15 = buildSeries(sc, 900);
    const h1 = buildSeries(sc, 3600);
    const h4 = buildSeries(sc, 14400);
    const d1 = buildSeries(sc, 86400);
    const w1 = buildSeries(sc, 604800);
    expect(m5.length).toBeGreaterThan(m15.length);
    expect(h4.length).toBeGreaterThan(d1.length);
    // coarser timeframes reach further back in history than finer ones
    expect(h4[0]!.time).toBeLessThan(h1[0]!.time);
    expect(h1[0]!.time).toBeLessThan(m15[0]!.time);
    expect(m15[0]!.time).toBeLessThanOrEqual(m5[0]!.time);
    expect(d1.length).toBeGreaterThan(w1.length);
    expect(d1.length).toBeGreaterThan(500);
    // M15 candles are exact aggregates of M5 candles
    const byTime = new Map(m5.map((c) => [c.time, c]));
    for (const c of m15.slice(-50)) {
      const parts = [0, 300, 600].map((o) => byTime.get(c.time + o)).filter(Boolean);
      if (parts.length === 3) {
        expect(c.open).toBe(parts[0]!.open);
        expect(c.close).toBe(parts[2]!.close);
        expect(c.high).toBe(Math.max(...parts.map((p) => p!.high)));
        expect(c.low).toBe(Math.min(...parts.map((p) => p!.low)));
      }
    }
    // H4 candles are exact aggregates of H1 candles
    const h1Map = new Map(h1.map((c) => [c.time, c]));
    for (const c of h4.slice(-40)) {
      const parts = [0, 1, 2, 3].map((k) => h1Map.get(c.time + k * 3600)).filter(Boolean);
      if (parts.length === 4) {
        expect(c.open).toBe(parts[0]!.open);
        expect(c.close).toBe(parts[3]!.close);
        expect(c.high).toBe(Math.max(...parts.map((p) => p!.high)));
        expect(c.low).toBe(Math.min(...parts.map((p) => p!.low)));
      }
    }
    // series are strictly increasing in time
    for (const s of [m5, m15, h1, h4, d1, w1]) for (let i = 1; i < s.length; i++) expect(s[i]!.time > s[i - 1]!.time).toBe(true);
  });
});

describe('live candles', () => {
  const mk = (): SymbolCandles => {
    const tiers = TIER_RESOLUTIONS.map((res) => makeTier(res, 0));
    // tiers must be contiguous: H4 [0,14400) M30 [14400,16200) M5 [16200, 16500) M1 [16500, 16560)
    pushToTier(tiers[0]!, { time: 0, open: 1, high: 1.2, low: 0.9, close: 1.1 });
    tiers[1]!.start = 14400;
    pushToTier(tiers[1]!, { time: 14400, open: 1.1, high: 1.15, low: 1.05, close: 1.12 });
    tiers[2]!.start = 16200;
    pushToTier(tiers[2]!, { time: 16200, open: 1.12, high: 1.14, low: 1.1, close: 1.13 });
    tiers[3]!.start = 16500;
    pushToTier(tiers[3]!, { time: 16500, open: 1.13, high: 1.14, low: 1.12, close: 1.135 });
    return { tiers, live: null };
  };
  it('starts a live candle, updates it and rolls to the next minute', () => {
    const sc = mk();
    expect(validateSymbolCandles(sc)).toBe(true);
    expect(applyTick(sc, 16560 + 5, 1.14)).toEqual([]);
    expect(sc.live).toEqual({ time: 16560, open: 1.135, high: 1.14, low: 1.135, close: 1.14 });
    applyTick(sc, 16560 + 20, 1.13);
    applyTick(sc, 16560 + 40, 1.15);
    expect(sc.live).toEqual({ time: 16560, open: 1.135, high: 1.15, low: 1.13, close: 1.15 });
    const touched = applyTick(sc, 16620 + 1, 1.145);
    expect(touched).toContain(3);
    expect(sc.tiers[3]!.o).toHaveLength(2);
    expect(sc.tiers[3]!.c[1]).toBe(1.15);
    expect(sc.live!.time).toBe(16620);
    expect(sc.live!.open).toBe(1.15);
    expect(tierEnd(sc.tiers[3]!)).toBe(16620);
  });
  it('fills gaps with flat candles instead of breaking contiguity', () => {
    const sc = mk();
    applyTick(sc, 16560 + 1, 1.14);
    applyTick(sc, 16560 + 60 * 4 + 1, 1.2); // jumped 4 minutes
    expect(tierEnd(sc.tiers[3]!)).toBe(sc.live!.time);
    expect(sc.tiers[3]!.o.length).toBe(1 + 4);
  });
  it('reports the forming candle of a higher timeframe', () => {
    const sc = mk();
    applyTick(sc, 16560 + 1, 1.14);
    const m5 = currentCandle(sc, 300)!;
    expect(m5.time).toBe(16500);
    expect(m5.open).toBe(1.13);
    expect(m5.high).toBe(1.14);
    expect(m5.close).toBe(1.14);
    const series = buildSeries(sc, 300);
    expect(series[series.length - 1]).toEqual(m5);
  });
  it('compacts old M1 candles into M5 without gaps', () => {
    const sc = mk();
    const m1 = sc.tiers[3]!;
    const m5 = sc.tiers[2]!;
    const start = m1.start;
    for (let i = 1; i < 8600; i++) {
      const p = 1.1 + (i % 50) * 0.0001;
      pushToTier(m1, { time: start + i * 60, open: p, high: p + 0.0002, low: p - 0.0002, close: p + 0.0001 });
    }
    const before = m1.o.length + m5.o.length * 5;
    const touched = compactTiers(sc);
    expect(touched).toContain(3);
    expect(touched).toContain(2);
    expect(m1.o.length).toBeLessThan(8300);
    expect(m1.o.length).toBeLessThanOrEqual(7200 + 5);
    expect(tierEnd(m5)).toBe(m1.start);
    expect(m1.start % 300).toBe(0);
    expect(m1.o.length + m5.o.length * 5).toBe(before);
    expect(validateSymbolCandles(sc)).toBe(true);
  });
});

describe('market simulator', () => {
  const settings = { volatilityMultiplier: 1, dynamicSpread: false, spreads: {} };
  it('produces valid bid/ask quotes with the configured spread', () => {
    const sim = MarketSimulator.create(5, NOW, settings);
    for (let i = 0; i < 120; i++) sim.step(1);
    for (const sym of ALL_SYMBOLS) {
      const spec = SPECS[sym]!;
      const q = sim.quotes[sym]!;
      expect(q.ask > q.bid).toBe(true);
      expect((q.ask - q.bid) / spec.pipSize).toBeCloseTo(spec.defaultSpreadPips, 6);
      expect(q.time).toBe(sim.simTime * 1000);
    }
    sim.updateSettings({ spreads: { EURUSD: 2.5 } });
    expect((sim.quotes.EURUSD!.ask - sim.quotes.EURUSD!.bid) / 0.0001).toBeCloseTo(2.5, 6);
  });
  it('moves prices realistically and keeps cross pairs consistent', () => {
    const sim = MarketSimulator.create(77, NOW, settings);
    const start = sim.quotes.EURUSD!.bid;
    let maxMove = 0;
    for (let i = 0; i < 3600; i++) {
      sim.step(1);
      maxMove = Math.max(maxMove, Math.abs(sim.quotes.EURUSD!.bid - start) / 0.0001);
    }
    expect(maxMove).toBeGreaterThan(0.5);
    expect(maxMove).toBeLessThan(150);
    const e = sim.quotes.EURUSD!.bid;
    const j = sim.quotes.USDJPY!.bid;
    expect(Math.abs(sim.quotes.EURJPY!.bid / (e * j) - 1)).toBeLessThan(1e-4);
  });
  it('resumes exactly from a saved snapshot', () => {
    const a = MarketSimulator.create(31337, NOW, settings);
    for (let i = 0; i < 500; i++) a.step(1);
    const snap = JSON.parse(JSON.stringify(a.snapshot()));
    const candles = JSON.parse(JSON.stringify(a.candles));
    const b = MarketSimulator.restore(snap, candles, settings);
    for (let i = 0; i < 300; i++) {
      a.step(1);
      b.step(1);
    }
    expect(b.quotes).toEqual(a.quotes);
    expect(b.simTime).toBe(a.simTime);
    expect(b.getSeries('EURUSD', 'M5').slice(-3)).toEqual(a.getSeries('EURUSD', 'M5').slice(-3));
  });
  it('reports candle changes at minute boundaries and day rollover', () => {
    const sim = MarketSimulator.create(9, Date.UTC(2026, 0, 5, 23, 58, 30) / 1000, settings);
    let touchedCount = 0;
    let rolled = 0;
    for (let i = 0; i < 300; i++) {
      const r = sim.step(1);
      if (r.touched.size > 0) touchedCount++;
      if (r.dayRolled) rolled++;
    }
    expect(touchedCount).toBeGreaterThanOrEqual(4);
    expect(rolled).toBe(1);
  });
  it('keeps the live candle consistent with quotes', () => {
    const sim = MarketSimulator.create(11, NOW, settings);
    for (let i = 0; i < 200; i++) sim.step(1);
    const cur = sim.getCurrent('EURUSD', 'M1')!;
    expect(cur.close).toBe(sim.quotes.EURUSD!.bid);
    expect(cur.high >= cur.close && cur.low <= cur.close).toBe(true);
    const series = sim.getSeries('EURUSD', 'H1');
    expect(series[series.length - 1]!.close).toBe(sim.quotes.EURUSD!.bid);
    expect(sim.reference24h('EURUSD')).toBeGreaterThan(0);
  });
  it('widens spreads in high-volatility regimes when dynamic spread is enabled', () => {
    const sim = MarketSimulator.create(3, NOW, { ...settings, dynamicSpread: true, volatilityMultiplier: 1 });
    let widest = 0;
    for (let i = 0; i < 3000; i++) {
      sim.step(1);
      widest = Math.max(widest, (sim.quotes.EURUSD!.ask - sim.quotes.EURUSD!.bid) / 0.0001);
    }
    expect(widest).toBeGreaterThanOrEqual(1);
  });
});

describe('session profile', () => {
  it('is busiest around the London/New York overlap and has unit mean variance', () => {
    expect(sessionMultiplier(14.5 * 3600)).toBeGreaterThan(sessionMultiplier(3 * 3600));
    let sq = 0;
    for (let m = 0; m < 1440; m++) sq += sessionMultiplier(m * 60) ** 2;
    expect(sq / 1440).toBeCloseTo(1, 1);
  });
});

describe('formatting helpers', () => {
  it('rounds and formats money', () => {
    expect(roundMoney(1.005, 'USD')).toBe(1.01);
    expect(roundMoney(-2.675, 'USD')).toBe(-2.68);
    expect(roundMoney(1234.5, 'JPY')).toBe(1235);
    expect(formatMoney(1234.5, 'USD')).toBe('$1,234.50');
    expect(formatMoney(-9.9, 'USD')).toBe('-$9.90');
    expect(formatMoney(5, 'USD', { sign: true })).toBe('+$5.00');
    expect(formatMoney(NaN, 'USD')).toBe('—');
  });
  it('splits a price into big figure, pips and fractional pip', () => {
    expect(splitPrice(1.08523, 5)).toEqual(['1.08', '52', '3']);
    expect(splitPrice(150.234, 3)).toEqual(['150.', '23', '4']);
  });
});
