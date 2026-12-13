import type { CurrencyCode, InstrumentSpec } from '../types';

interface MajorDef {
  symbol: string;
  base: CurrencyCode;
  quote: CurrencyCode;
  digits: number;
  spread: number;
  vol: number;
  start: number;
  swapL: number;
  swapS: number;
}

// Synthetic anchors. These are NOT real market prices.
const MAJOR_DEFS: MajorDef[] = [
  { symbol: 'EURUSD', base: 'EUR', quote: 'USD', digits: 5, spread: 1.0, vol: 0.45, start: 1.085, swapL: -0.65, swapS: 0.15 },
  { symbol: 'GBPUSD', base: 'GBP', quote: 'USD', digits: 5, spread: 1.3, vol: 0.55, start: 1.27, swapL: -0.35, swapS: -0.1 },
  { symbol: 'USDJPY', base: 'USD', quote: 'JPY', digits: 3, spread: 1.1, vol: 0.6, start: 150.0, swapL: 1.1, swapS: -1.6 },
  { symbol: 'USDCHF', base: 'USD', quote: 'CHF', digits: 5, spread: 1.5, vol: 0.5, start: 0.88, swapL: 0.35, swapS: -0.95 },
  { symbol: 'USDCAD', base: 'USD', quote: 'CAD', digits: 5, spread: 1.6, vol: 0.42, start: 1.36, swapL: -0.1, swapS: -0.3 },
  { symbol: 'AUDUSD', base: 'AUD', quote: 'USD', digits: 5, spread: 1.3, vol: 0.62, start: 0.66, swapL: -0.25, swapS: 0.0 },
  { symbol: 'NZDUSD', base: 'NZD', quote: 'USD', digits: 5, spread: 1.6, vol: 0.66, start: 0.61, swapL: -0.2, swapS: -0.05 },
];

export interface CrossDef {
  symbol: string;
  base: CurrencyCode;
  quote: CurrencyCode;
  digits: number;
  spread: number;
  vol: number;
  swapL: number;
  swapS: number;
  /** price = Π price(leg.symbol) ^ leg.w */
  legs: { symbol: string; w: number }[];
}

export const CROSS_DEFS: CrossDef[] = [
  {
    symbol: 'EURGBP', base: 'EUR', quote: 'GBP', digits: 5, spread: 1.4, vol: 0.33, swapL: -0.55, swapS: 0.1,
    legs: [{ symbol: 'EURUSD', w: 1 }, { symbol: 'GBPUSD', w: -1 }],
  },
  {
    symbol: 'EURJPY', base: 'EUR', quote: 'JPY', digits: 3, spread: 1.8, vol: 0.62, swapL: 0.6, swapS: -1.4,
    legs: [{ symbol: 'EURUSD', w: 1 }, { symbol: 'USDJPY', w: 1 }],
  },
  {
    symbol: 'GBPJPY', base: 'GBP', quote: 'JPY', digits: 3, spread: 2.5, vol: 0.68, swapL: 0.9, swapS: -1.9,
    legs: [{ symbol: 'GBPUSD', w: 1 }, { symbol: 'USDJPY', w: 1 }],
  },
];

/**
 * Exposure of each major pair to three latent market factors:
 * [USD strength, risk / commodity sentiment, European factor].
 * Drives realistic correlations (EURUSD ↔ GBPUSD positive, EURUSD ↔ USDCHF negative, …).
 */
export const FACTOR_LOADINGS: Record<string, [number, number, number]> = {
  EURUSD: [-0.55, 0.1, 0.35],
  GBPUSD: [-0.5, 0.1, 0.3],
  USDJPY: [0.5, 0.2, 0.0],
  USDCHF: [0.55, -0.15, -0.35],
  USDCAD: [0.5, -0.3, 0.0],
  AUDUSD: [-0.5, 0.35, 0.05],
  NZDUSD: [-0.5, 0.35, 0.05],
};

function build(): Record<string, InstrumentSpec> {
  const out: Record<string, InstrumentSpec> = {};
  for (const d of MAJOR_DEFS) {
    out[d.symbol] = {
      symbol: d.symbol,
      display: `${d.base}/${d.quote}`,
      base: d.base,
      quote: d.quote,
      kind: 'major',
      digits: d.digits,
      pipSize: d.digits === 3 ? 0.01 : 0.0001,
      contractSize: 100000,
      defaultSpreadPips: d.spread,
      dailyVolPct: d.vol,
      startPrice: d.start,
      swapLongPips: d.swapL,
      swapShortPips: d.swapS,
    };
  }
  for (const c of CROSS_DEFS) {
    let start = 1;
    for (const leg of c.legs) start *= (out[leg.symbol]?.startPrice ?? 1) ** leg.w;
    const digits = c.digits;
    out[c.symbol] = {
      symbol: c.symbol,
      display: `${c.base}/${c.quote}`,
      base: c.base,
      quote: c.quote,
      kind: 'cross',
      digits,
      pipSize: digits === 3 ? 0.01 : 0.0001,
      contractSize: 100000,
      defaultSpreadPips: c.spread,
      dailyVolPct: c.vol,
      startPrice: Number(start.toFixed(digits)),
      swapLongPips: c.swapL,
      swapShortPips: c.swapS,
    };
  }
  return out;
}

export const SPECS: Record<string, InstrumentSpec> = build();
export const MAJOR_SYMBOLS: string[] = MAJOR_DEFS.map((d) => d.symbol);
export const CROSS_SYMBOLS: string[] = CROSS_DEFS.map((d) => d.symbol);
export const ALL_SYMBOLS: string[] = [...MAJOR_SYMBOLS, ...CROSS_SYMBOLS];

export function getSpec(symbol: string): InstrumentSpec | undefined {
  return Object.prototype.hasOwnProperty.call(SPECS, symbol) ? SPECS[symbol] : undefined;
}

export function isKnownSymbol(symbol: string): boolean {
  return getSpec(symbol) !== undefined;
}

const CURRENCY_NAMES: Record<CurrencyCode, string> = {
  USD: 'US Dollar', EUR: 'Euro', GBP: 'British Pound', JPY: 'Japanese Yen',
  CHF: 'Swiss Franc', CAD: 'Canadian Dollar', AUD: 'Australian Dollar', NZD: 'New Zealand Dollar',
};

/** Case-insensitive search over symbol, display name and currency names. */
export function searchSymbols(query: string, universe: string[] = ALL_SYMBOLS): string[] {
  const q = query.trim().toLowerCase().replace(/[\s/_-]/g, '');
  if (!q) return universe;
  return universe.filter((s) => {
    const spec = SPECS[s];
    if (!spec) return false;
    const hay = `${spec.symbol} ${spec.base} ${spec.quote} ${CURRENCY_NAMES[spec.base]} ${CURRENCY_NAMES[spec.quote]}`
      .toLowerCase()
      .replace(/[\s/_-]/g, '');
    return hay.includes(q);
  });
}
