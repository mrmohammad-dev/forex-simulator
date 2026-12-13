import type { CandleRecord } from './database';
import { ALL_SYMBOLS } from '../engine/instruments';
import { TIER_RESOLUTIONS, tierEnd, validateSymbolCandles, type SymbolCandles, type Tier } from '../engine/candles';
import type { Candle } from '../types';

/** Snapshot (copy) the given tiers of a symbol into storable records. */
export function tierRecords(symbol: string, sc: SymbolCandles, tiers: number[]): CandleRecord[] {
  const out: CandleRecord[] = [];
  for (const k of tiers) {
    const t = sc.tiers[k];
    if (!t) continue;
    out.push({ symbol, tier: k, res: t.res, start: t.start, o: t.o.slice(), h: t.h.slice(), l: t.l.slice(), c: t.c.slice() });
  }
  return out;
}

export function allTierRecords(candles: Record<string, SymbolCandles>): CandleRecord[] {
  const out: CandleRecord[] = [];
  for (const sym of ALL_SYMBOLS) {
    const sc = candles[sym];
    if (sc) out.push(...tierRecords(sym, sc, sc.tiers.map((_, i) => i)));
  }
  return out;
}

/**
 * Rebuild the in-memory candle store from stored records. Returns null when the data is
 * incomplete or inconsistent (the caller then regenerates the market history).
 * A saved live candle is only kept when it directly continues the finest tier.
 */
export function candlesFromRecords(
  records: CandleRecord[],
  live: Record<string, Candle | null> = {},
): Record<string, SymbolCandles> | null {
  const out: Record<string, SymbolCandles> = {};
  for (const sym of ALL_SYMBOLS) {
    const tiers: Tier[] = [];
    for (let k = 0; k < TIER_RESOLUTIONS.length; k++) {
      const r = records.find((x) => x.symbol === sym && x.tier === k);
      if (!r || !Array.isArray(r.o) || !Array.isArray(r.h) || !Array.isArray(r.l) || !Array.isArray(r.c)) return null;
      tiers.push({ res: r.res, start: r.start, o: r.o.slice(), h: r.h.slice(), l: r.l.slice(), c: r.c.slice() });
    }
    const sc: SymbolCandles = { tiers, live: null };
    if (!validateSymbolCandles(sc)) return null;
    for (const t of tiers) {
      for (const arr of [t.o, t.h, t.l, t.c]) for (const v of arr) if (typeof v !== 'number' || !Number.isFinite(v)) return null;
    }
    const lv = live[sym];
    const finest = tiers[tiers.length - 1] as Tier;
    if (lv && Number.isFinite(lv.time) && lv.time === tierEnd(finest)) sc.live = { ...lv };
    out[sym] = sc;
  }
  return out;
}
