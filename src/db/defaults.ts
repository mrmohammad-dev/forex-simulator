import type { Language, Preferences, TimeframeId } from '../types';
import { TIMEFRAMES } from '../types';
import { ALL_SYMBOLS, isKnownSymbol } from '../engine/instruments';
import { DEFAULT_LOT_LIMITS, sanitizeLotLimits } from '../trading/lots';
import { clamp } from '../utils/math';

export const SPEED_OPTIONS = [1, 5, 10, 30, 60, 300] as const;
export const DEFAULT_WATCHLIST: string[] = [...ALL_SYMBOLS];

export const DEFAULT_PREFERENCES: Preferences = {
  language: 'en',
  activeAccountId: '',
  selectedSymbol: 'EURUSD',
  timeframe: 'M15',
  speed: 10,
  paused: false,
  volatilityMultiplier: 1,
  dynamicSpread: false,
  spreads: {},
  lotLimits: DEFAULT_LOT_LIMITS,
  minStopPips: 1,
  showBidAsk: true,
  showPositionLines: true,
};

function num(v: unknown, def: number, min: number, max: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : def;
}

/** Merge stored/untrusted preferences into a valid Preferences object. */
export function sanitizePreferences(raw: unknown): Preferences {
  const d = DEFAULT_PREFERENCES;
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const language: Language = r.language === 'fa' ? 'fa' : 'en';
  const tf = TIMEFRAMES.find((t) => t.id === r.timeframe);
  const timeframe: TimeframeId = tf ? tf.id : d.timeframe;
  const spreads: Record<string, number> = {};
  if (r.spreads && typeof r.spreads === 'object') {
    for (const [k, v] of Object.entries(r.spreads as Record<string, unknown>)) {
      if (isKnownSymbol(k) && typeof v === 'number' && Number.isFinite(v)) spreads[k] = clamp(v, 0, 50);
    }
  }
  const selected = typeof r.selectedSymbol === 'string' && isKnownSymbol(r.selectedSymbol) ? r.selectedSymbol : d.selectedSymbol;
  return {
    language,
    activeAccountId: typeof r.activeAccountId === 'string' ? r.activeAccountId : '',
    selectedSymbol: selected,
    timeframe,
    speed: num(r.speed, d.speed, 0.1, 1000),
    paused: typeof r.paused === 'boolean' ? r.paused : d.paused,
    volatilityMultiplier: num(r.volatilityMultiplier, d.volatilityMultiplier, 0.25, 4),
    dynamicSpread: typeof r.dynamicSpread === 'boolean' ? r.dynamicSpread : d.dynamicSpread,
    spreads,
    lotLimits: sanitizeLotLimits(r.lotLimits as Partial<typeof d.lotLimits> | undefined),
    minStopPips: num(r.minStopPips, d.minStopPips, 0, 100),
    showBidAsk: typeof r.showBidAsk === 'boolean' ? r.showBidAsk : d.showBidAsk,
    showPositionLines: typeof r.showPositionLines === 'boolean' ? r.showPositionLines : d.showPositionLines,
  };
}

export function sanitizeWatchlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_WATCHLIST];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of raw) {
    if (typeof s === 'string' && isKnownSymbol(s) && !seen.has(s)) {
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}
