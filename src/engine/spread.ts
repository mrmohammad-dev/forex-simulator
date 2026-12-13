import type { InstrumentSpec, Quote } from '../types';
import { clamp, roundTo } from '../utils/math';

/**
 * Spread in price units. When `dynamic` is on the spread widens while the simulated
 * volatility regime is elevated (regime 1 = normal). Always quantised to whole points
 * (1/10 pip) and never smaller than one point.
 */
export function spreadPrice(
  spec: InstrumentSpec,
  spreadPips: number,
  regime = 1,
  dynamic = false,
): number {
  const mult = dynamic ? clamp(1 + 0.6 * (regime - 1.2), 1, 3) : 1;
  const point = spec.pipSize / 10;
  const raw = Math.max(0, spreadPips) * mult * spec.pipSize;
  const quantised = roundTo(Math.round(raw / point) * point, spec.digits);
  return Math.max(point, quantised);
}

export function makeQuote(spec: InstrumentSpec, bid: number, spread: number, time: number): Quote {
  const b = roundTo(bid, spec.digits);
  return { bid: b, ask: roundTo(b + spread, spec.digits), time };
}
