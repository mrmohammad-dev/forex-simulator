import type { InstrumentSpec, PendingKind, Quote, Side } from '../types';
import { fail, ok, type Result } from '../utils/result';

const EPS = 1e-9;

function fmt(spec: InstrumentSpec, v: number): string {
  return v.toFixed(spec.digits);
}

/**
 * Validate stop-loss / take-profit against a reference price.
 * For BUY: SL below and TP above the reference; for SELL the opposite.
 * `minStopPips` is the minimum allowed distance (like a broker's "stops level").
 */
export function validateStops(
  side: Side,
  reference: number,
  sl: number | null,
  tp: number | null,
  spec: InstrumentSpec,
  minStopPips: number,
): Result<true> {
  const d = Math.max(0, minStopPips) * spec.pipSize;
  if (sl !== null) {
    if (!Number.isFinite(sl) || sl <= 0) return fail('INVALID_PRICE');
    if (side === 'BUY' && sl > reference - d + EPS) return fail('SL_MUST_BE_BELOW', { limit: fmt(spec, reference - d) });
    if (side === 'SELL' && sl < reference + d - EPS) return fail('SL_MUST_BE_ABOVE', { limit: fmt(spec, reference + d) });
  }
  if (tp !== null) {
    if (!Number.isFinite(tp) || tp <= 0) return fail('INVALID_PRICE');
    if (side === 'BUY' && tp < reference + d - EPS) return fail('TP_MUST_BE_ABOVE', { limit: fmt(spec, reference + d) });
    if (side === 'SELL' && tp > reference - d + EPS) return fail('TP_MUST_BE_BELOW', { limit: fmt(spec, reference - d) });
  }
  return ok(true);
}

/** Entry price rules for pending orders relative to the current market. */
export function validatePendingPrice(
  kind: PendingKind,
  price: number,
  quote: Quote,
  spec: InstrumentSpec,
  minStopPips: number,
): Result<true> {
  if (!Number.isFinite(price) || price <= 0) return fail('INVALID_PRICE');
  const d = Math.max(0, minStopPips) * spec.pipSize;
  switch (kind) {
    case 'BUY_LIMIT':
      return price <= quote.ask - d + EPS ? ok(true) : fail('PRICE_MUST_BE_BELOW', { limit: fmt(spec, quote.ask - d) });
    case 'BUY_STOP':
      return price >= quote.ask + d - EPS ? ok(true) : fail('PRICE_MUST_BE_ABOVE', { limit: fmt(spec, quote.ask + d) });
    case 'SELL_LIMIT':
      return price >= quote.bid + d - EPS ? ok(true) : fail('PRICE_MUST_BE_ABOVE', { limit: fmt(spec, quote.bid + d) });
    case 'SELL_STOP':
      return price <= quote.bid - d + EPS ? ok(true) : fail('PRICE_MUST_BE_BELOW', { limit: fmt(spec, quote.bid - d) });
  }
}
