import { Rng } from './rng';
import { MarketModel, type ModelState } from './model';
import { ALL_SYMBOLS, SPECS } from './instruments';
import { makeTier, pushToTier, type SymbolCandles } from './candles';
import { roundTo } from '../utils/math';

const DAY = 86400;

/** [resolution seconds, days covered] for each tier, oldest first. */
const REGIONS: [number, number][] = [
  [14400, 550],
  [1800, 150],
  [300, 25],
  [60, 4],
];

export interface GeneratedHistory {
  candles: Record<string, SymbolCandles>;
  model: ModelState;
  rng: Rng;
  /** Time (seconds) at which history ends and live simulation begins. */
  endTime: number;
}

/**
 * Deterministically generate ≈2 years of candles that end at `endTimeSec` (floored to a minute).
 * The same seed always produces the same history.
 */
export function generateHistory(seed: number, endTimeSec: number): GeneratedHistory {
  const rng = new Rng(seed);
  const model = new MarketModel(rng);
  const end = Math.floor(endTimeSec / 60) * 60;
  const dayStart = Math.floor(end / DAY) * DAY;

  // Region boundaries are whole days, so every tier start is aligned to all coarser resolutions.
  const starts: number[] = [];
  let cursor = dayStart - REGIONS[REGIONS.length - 1]![1] * DAY;
  for (let k = REGIONS.length - 1; k >= 0; k--) {
    starts[k] = cursor;
    if (k > 0) cursor -= REGIONS[k - 1]![1] * DAY;
  }
  // `starts[k]` is where tier k begins; the final (M1) tier ends at `end`.
  const candles: Record<string, SymbolCandles> = {};
  for (const sym of ALL_SYMBOLS) {
    candles[sym] = { tiers: REGIONS.map(([res], k) => makeTier(res, starts[k] as number)), live: null };
  }

  for (let k = 0; k < REGIONS.length; k++) {
    const [res] = REGIONS[k] as [number, number];
    const from = starts[k] as number;
    const to = k + 1 < REGIONS.length ? (starts[k + 1] as number) : end;
    for (let t = from; t < to; t += res) {
      const step = model.stepCandle(res, t);
      for (const sym of ALL_SYMBOLS) {
        const spec = SPECS[sym];
        const ohlc = step[sym];
        const sc = candles[sym];
        if (!spec || !ohlc || !sc) continue;
        const d = spec.digits;
        const o = roundTo(ohlc[0], d);
        const c = roundTo(ohlc[3], d);
        const h = Math.max(roundTo(ohlc[1], d), o, c);
        const l = Math.min(roundTo(ohlc[2], d), o, c);
        pushToTier(sc.tiers[k] as SymbolCandles['tiers'][number], { time: t, open: o, high: h, low: l, close: c });
      }
    }
  }
  return { candles, model: model.state, rng, endTime: end };
}


/** Generate deterministic market history without blocking the browser UI. */
export async function generateHistoryAsync(
  seed: number,
  endTimeSec: number,
  onProgress?: (progress: number) => void,
): Promise<GeneratedHistory> {
  const rng = new Rng(seed);
  const model = new MarketModel(rng);
  const end = Math.floor(endTimeSec / 60) * 60;
  const dayStart = Math.floor(end / DAY) * DAY;

  const starts: number[] = [];
  let cursor = dayStart - REGIONS[REGIONS.length - 1]![1] * DAY;

  for (let k = REGIONS.length - 1; k >= 0; k--) {
    starts[k] = cursor;
    if (k > 0) cursor -= REGIONS[k - 1]![1] * DAY;
  }

  const candles: Record<string, SymbolCandles> = {};

  for (const sym of ALL_SYMBOLS) {
    candles[sym] = {
      tiers: REGIONS.map(([res], k) => makeTier(res, starts[k] as number)),
      live: null
    };
  }

  const totalSteps = REGIONS.reduce(
    (sum, [res, days]) => sum + days * DAY / res,
    0
  );

  let completed = 0;

  for (let k = 0; k < REGIONS.length; k++) {
    const [res] = REGIONS[k] as [number, number];
    const from = starts[k] as number;
    const to = k + 1 < REGIONS.length
      ? starts[k + 1] as number
      : end;

    for (let t = from; t < to; t += res) {
      const step = model.stepCandle(res, t);

      for (const sym of ALL_SYMBOLS) {
        const spec = SPECS[sym];
        const ohlc = step[sym];
        const sc = candles[sym];

        if (!spec || !ohlc || !sc) continue;

        const d = spec.digits;
        const o = roundTo(ohlc[0], d);
        const c = roundTo(ohlc[3], d);
        const h = Math.max(roundTo(ohlc[1], d), o, c);
        const l = Math.min(roundTo(ohlc[2], d), o, c);

        pushToTier(sc.tiers[k] as SymbolCandles['tiers'][number], {
          time: t, open: o, high: h, low: l, close: c
        });
      }

      completed++;

      if (completed % 100 === 0 || completed === totalSteps) {
        onProgress?.(completed / totalSteps);

        // Give the browser a chance to render and process other events.
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  }

  onProgress?.(1);

  return {
    candles,
    model: model.state,
    rng,
    endTime: end
  };
}
