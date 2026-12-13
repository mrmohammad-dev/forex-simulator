import type { QuoteBook, Quote } from '../types';
import { SPECS } from '../engine/instruments';
import { DEFAULT_LOT_LIMITS } from './lots';
import { createAccount, createTradingState, type TradingContext, type TradingState } from './engine';

/** Helpers shared by unit tests (not used by the app). */

export const BASE_PRICES: Record<string, number> = {
  EURUSD: 1.1, GBPUSD: 1.25, USDJPY: 150, USDCHF: 0.9, USDCAD: 1.35,
  AUDUSD: 0.65, NZDUSD: 0.6, EURGBP: 0.88, EURJPY: 165, GBPJPY: 187.5,
};

export function quote(symbol: string, bid: number, spreadPips = 1, time = 0): Quote {
  const spec = SPECS[symbol];
  if (!spec) throw new Error(`unknown symbol ${symbol}`);
  const spread = spreadPips * spec.pipSize;
  return {
    bid: Number(bid.toFixed(spec.digits)),
    ask: Number((bid + spread).toFixed(spec.digits)),
    time,
  };
}

/** A complete quote book at base prices, optionally overridden per symbol (bid prices). */
export function makeBook(overrides: Record<string, number> = {}, spreadPips = 1): QuoteBook {
  const book: QuoteBook = {};
  for (const [s, p] of Object.entries({ ...BASE_PRICES, ...overrides })) book[s] = quote(s, p, spreadPips);
  return book;
}

export function makeCtx(book: QuoteBook, now = 1_000_000): TradingContext {
  return { quotes: book, now, lotLimits: DEFAULT_LOT_LIMITS, minStopPips: 1 };
}

export function freshState(opts: Parameters<typeof createAccount>[2] = {}): TradingState {
  return createTradingState(createAccount('acc-1', 'Test', opts, 0), 0);
}
