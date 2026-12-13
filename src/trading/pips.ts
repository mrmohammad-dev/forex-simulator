import type { InstrumentSpec } from '../types';
import { roundTo } from '../utils/math';

/** One pip in price units (0.0001, or 0.01 for JPY pairs). */
export function pipSize(spec: InstrumentSpec): number {
  return spec.pipSize;
}

/** One point (fractional pip) = 1/10 pip. */
export function pointSize(spec: InstrumentSpec): number {
  return spec.pipSize / 10;
}

export function priceToPips(spec: InstrumentSpec, priceDelta: number): number {
  return priceDelta / spec.pipSize;
}

export function pipsToPrice(spec: InstrumentSpec, pips: number): number {
  return pips * spec.pipSize;
}

export function roundPrice(spec: InstrumentSpec, price: number): number {
  return roundTo(price, spec.digits);
}

/** Signed distance in pips, rounded to one decimal (0.1 pip = 1 point). */
export function distanceInPips(spec: InstrumentSpec, from: number, to: number): number {
  return roundTo(priceToPips(spec, to - from), 1);
}
