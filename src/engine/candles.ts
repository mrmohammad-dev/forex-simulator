import type { Candle } from '../types';

/**
 * Multi-resolution candle storage (a round-robin style database).
 *
 * Each symbol keeps four contiguous tiers, oldest/coarsest first:
 *   H4 (≈2 years) → M30 (≈5 months) → M5 (≈25 days) → M1 (≈5 days)
 * Every higher timeframe is aggregated from these base candles, so all timeframes are
 * consistent with each other. New data arrives at M1; when a tier grows past its cap the
 * oldest part is merged into the next coarser tier (so memory/storage stay bounded).
 */

export interface Tier {
  res: number; // seconds per candle
  start: number; // time of the first candle (seconds)
  o: number[];
  h: number[];
  l: number[];
  c: number[];
}

export interface SymbolCandles {
  tiers: Tier[]; // index 0 = coarsest / oldest
  live: Candle | null; // the forming M1 candle
}

export const TIER_RESOLUTIONS = [14400, 1800, 300, 60];
export const TIER_CAPS = [6000, 7200, 7200, 7200];
const NONE: number[] = [];

export function makeTier(res: number, start: number): Tier {
  return { res, start, o: [], h: [], l: [], c: [] };
}

export function tierEnd(t: Tier): number {
  return t.start + t.o.length * t.res;
}

export function pushToTier(t: Tier, c: Candle): void {
  t.o.push(c.open);
  t.h.push(c.high);
  t.l.push(c.low);
  t.c.push(c.close);
}

/** Start of the candle that contains `timeSec` for a timeframe; weeks start on Monday (UTC). */
export function bucketStart(timeSec: number, tfSec: number): number {
  if (tfSec === 604800) {
    const off = 4 * 86400;
    return Math.floor((timeSec - off) / tfSec) * tfSec + off;
  }
  return Math.floor(timeSec / tfSec) * tfSec;
}

/** All completed base candles aggregated to `tfSec`, plus the forming candle at the end. */
export function buildSeries(sc: SymbolCandles, tfSec: number): Candle[] {
  const out: Candle[] = [];
  let cur: Candle | null = null;
  let coverageStart = Number.POSITIVE_INFINITY;
  for (const t of sc.tiers) {
    if (t.res > tfSec || tfSec % t.res !== 0 || t.o.length === 0) continue;
    if (t.start < coverageStart) coverageStart = t.start;
    for (let i = 0; i < t.o.length; i++) {
      const bs = bucketStart(t.start + i * t.res, tfSec);
      const hi = t.h[i] as number;
      const lo = t.l[i] as number;
      if (cur && cur.time === bs) {
        if (hi > cur.high) cur.high = hi;
        if (lo < cur.low) cur.low = lo;
        cur.close = t.c[i] as number;
      } else {
        if (cur) out.push(cur);
        cur = { time: bs, open: t.o[i] as number, high: hi, low: lo, close: t.c[i] as number };
      }
    }
  }
  const live = sc.live;
  if (live && tfSec >= 60) {
    const bs = bucketStart(live.time, tfSec);
    if (cur && cur.time === bs) {
      if (live.high > cur.high) cur.high = live.high;
      if (live.low < cur.low) cur.low = live.low;
      cur.close = live.close;
    } else {
      if (cur) out.push(cur);
      cur = { time: bs, open: live.open, high: live.high, low: live.low, close: live.close };
    }
  }
  if (cur) out.push(cur);
  // Drop a first candle that is only partially covered by the available base data.
  const first = out[0];
  if (first && first.time < coverageStart && out.length > 1) out.shift();
  return out;
}

/** The currently forming candle of a timeframe (cheap: walks back from the newest data). */
export function currentCandle(sc: SymbolCandles, tfSec: number): Candle | null {
  const live = sc.live;
  if (!live) return null;
  const bs = bucketStart(live.time, tfSec);
  let o = live.open;
  let h = live.high;
  let l = live.low;
  const c = live.close;
  outer: for (let k = sc.tiers.length - 1; k >= 0; k--) {
    const t = sc.tiers[k];
    if (!t || t.res > tfSec || tfSec % t.res !== 0) continue;
    for (let i = t.o.length - 1; i >= 0; i--) {
      if (t.start + i * t.res < bs) break outer;
      o = t.o[i] as number;
      if ((t.h[i] as number) > h) h = t.h[i] as number;
      if ((t.l[i] as number) < l) l = t.l[i] as number;
    }
  }
  return { time: bs, open: o, high: h, low: l, close: c };
}

/**
 * Feed one price tick (seconds, price). Returns the indices of tiers that were modified
 * (empty while the tick stays inside the current minute).
 */
export function applyTick(sc: SymbolCandles, timeSec: number, price: number): number[] {
  const finest = sc.tiers[sc.tiers.length - 1];
  if (!finest) return NONE;
  const bs = Math.floor(timeSec / 60) * 60;
  let live = sc.live;

  if (!live) {
    // Start of a session (or recovery): bridge any gap with flat candles.
    let prev = finest.c.length > 0 ? (finest.c[finest.c.length - 1] as number) : price;
    for (let t = tierEnd(finest); t < bs; t += 60) pushToTier(finest, { time: t, open: prev, high: prev, low: prev, close: prev });
    prev = finest.c.length > 0 ? (finest.c[finest.c.length - 1] as number) : price;
    sc.live = { time: bs, open: prev, high: Math.max(prev, price), low: Math.min(prev, price), close: price };
    return NONE;
  }
  if (bs < live.time) return NONE;
  if (bs === live.time) {
    if (price > live.high) live.high = price;
    if (price < live.low) live.low = price;
    live.close = price;
    return NONE;
  }

  // The minute rolled over: store the finished candle, fill gaps, open a new one.
  let prevClose = live.close;
  if (live.time === tierEnd(finest)) pushToTier(finest, live);
  for (let t = tierEnd(finest); t < bs; t += 60) {
    pushToTier(finest, { time: t, open: prevClose, high: prevClose, low: prevClose, close: prevClose });
  }
  prevClose = finest.c.length > 0 ? (finest.c[finest.c.length - 1] as number) : prevClose;
  live = { time: bs, open: prevClose, high: Math.max(prevClose, price), low: Math.min(prevClose, price), close: price };
  sc.live = live;
  const touched = compactTiers(sc);
  if (!touched.includes(sc.tiers.length - 1)) touched.push(sc.tiers.length - 1);
  return touched;
}

/** Merge the oldest part of an over-full tier into the next coarser one. Returns touched tier indices. */
export function compactTiers(sc: SymbolCandles): number[] {
  const touched = new Set<number>();
  for (let k = sc.tiers.length - 1; k >= 0; k--) {
    const t = sc.tiers[k];
    if (!t) continue;
    const cap = TIER_CAPS[k] ?? Number.POSITIVE_INFINITY;
    if (t.o.length <= cap * 1.15) continue;

    if (k === 0) {
      const drop = t.o.length - cap;
      t.o.splice(0, drop);
      t.h.splice(0, drop);
      t.l.splice(0, drop);
      t.c.splice(0, drop);
      t.start += drop * t.res;
      touched.add(0);
      continue;
    }
    const coarse = sc.tiers[k - 1];
    if (!coarse || tierEnd(coarse) !== t.start || coarse.res % t.res !== 0) continue;
    const ratio = coarse.res / t.res;
    const n = Math.min(t.o.length - (t.o.length % ratio), Math.ceil((t.o.length - cap) / ratio) * ratio);
    if (n <= 0) continue;
    for (let g = 0; g < n; g += ratio) {
      let hi = -Infinity;
      let lo = Infinity;
      for (let j = g; j < g + ratio; j++) {
        if ((t.h[j] as number) > hi) hi = t.h[j] as number;
        if ((t.l[j] as number) < lo) lo = t.l[j] as number;
      }
      pushToTier(coarse, {
        time: t.start + g * t.res,
        open: t.o[g] as number,
        high: hi,
        low: lo,
        close: t.c[g + ratio - 1] as number,
      });
    }
    t.o.splice(0, n);
    t.h.splice(0, n);
    t.l.splice(0, n);
    t.c.splice(0, n);
    t.start += n * t.res;
    touched.add(k);
    touched.add(k - 1);
  }
  return [...touched];
}

/** Open price of the base candle that contains `timeSec` (used for the 24h reference). */
export function openPriceAt(sc: SymbolCandles, timeSec: number): number | null {
  const live = sc.live;
  if (live && timeSec >= live.time) return live.open;
  for (let k = sc.tiers.length - 1; k >= 0; k--) {
    const t = sc.tiers[k];
    if (!t || t.o.length === 0) continue;
    if (timeSec >= t.start && timeSec < tierEnd(t)) {
      return t.o[Math.floor((timeSec - t.start) / t.res)] as number;
    }
  }
  for (const t of sc.tiers) if (t.o.length > 0) return t.o[0] as number;
  return live ? live.open : null;
}

export function lastClose(sc: SymbolCandles): number | null {
  if (sc.live) return sc.live.close;
  for (let k = sc.tiers.length - 1; k >= 0; k--) {
    const t = sc.tiers[k];
    if (t && t.c.length > 0) return t.c[t.c.length - 1] as number;
  }
  return null;
}

/** Structural sanity check used after loading stored data. */
export function validateSymbolCandles(sc: SymbolCandles): boolean {
  if (sc.tiers.length !== TIER_RESOLUTIONS.length) return false;
  for (let k = 0; k < sc.tiers.length; k++) {
    const t = sc.tiers[k] as Tier;
    if (t.res !== TIER_RESOLUTIONS[k]) return false;
    const n = t.o.length;
    if (n === 0 || t.h.length !== n || t.l.length !== n || t.c.length !== n) return false;
    if (!Number.isFinite(t.start) || t.start % t.res !== 0) return false;
    if (k > 0 && tierEnd(sc.tiers[k - 1] as Tier) !== t.start) return false;
  }
  return true;
}
