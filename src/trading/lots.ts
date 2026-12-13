import type { LotLimits } from '../types';
import { fail, ok, type Result } from '../utils/result';
import { roundTo } from '../utils/math';

export const STANDARD_LOTS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5] as const;

export const DEFAULT_LOT_LIMITS: LotLimits = { min: 0.01, max: 100, step: 0.01 };

/** Snap to the lot step (avoids 0.30000000000000004 style values). */
export function roundLots(lots: number, step = 0.01): number {
  if (!Number.isFinite(lots)) return NaN;
  return roundTo(Math.round(lots / step + 1e-9) * step, 8);
}

export function lotsToUnits(lots: number, contractSize: number): number {
  return lots * contractSize;
}

export function validateLots(lots: number, limits: LotLimits): Result<number> {
  if (typeof lots !== 'number' || !Number.isFinite(lots) || lots <= 0) return fail('LOTS_INVALID');
  if (lots < limits.min - 1e-9) return fail('LOTS_BELOW_MIN', { min: limits.min });
  if (lots > limits.max + 1e-9) return fail('LOTS_ABOVE_MAX', { max: limits.max });
  const snapped = roundLots(lots, limits.step);
  if (Math.abs(snapped - lots) > 1e-9) return fail('LOTS_STEP', { step: limits.step });
  return ok(snapped);
}

export function sanitizeLotLimits(l: Partial<LotLimits> | undefined): LotLimits {
  const step = l?.step && l.step > 0 ? l.step : DEFAULT_LOT_LIMITS.step;
  const min = l?.min && l.min > 0 ? l.min : DEFAULT_LOT_LIMITS.min;
  const max = l?.max && l.max >= min ? l.max : Math.max(DEFAULT_LOT_LIMITS.max, min);
  return { min, max, step };
}
