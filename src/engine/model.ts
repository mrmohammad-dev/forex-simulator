import { Rng } from './rng';
import { CROSS_DEFS, FACTOR_LOADINGS, MAJOR_SYMBOLS, SPECS, ALL_SYMBOLS } from './instruments';

/**
 * Synthetic multi-pair price model.
 *
 *  - Seven "major" pairs are simulated as log-price processes with
 *      * three correlated latent factors (USD, risk/commodity, Europe) + idiosyncratic noise
 *      * stochastic volatility (OU process on log-vol, partly shared between pairs)
 *      * a slowly varying drift (OU) that creates trending / ranging phases
 *      * an intraday session profile (quiet Asia, busy London/New York overlap)
 *      * weak mean reversion towards the anchor price so long runs stay plausible
 *  - Cross pairs (EURGBP, EURJPY, GBPJPY) are *derived* from the majors, so the
 *    synthetic market is free of triangular arbitrage and currency conversion is consistent.
 */

export interface MajorState {
  logP: number;
  drift: number;
  volLog: number;
}
export interface ModelState {
  majors: Record<string, MajorState>;
}

export interface StepInfo {
  /** Variance of the log return over the step, per symbol (used for candle extremes). */
  variance: Record<string, number>;
  /** Volatility regime per symbol: 1 = normal. */
  regime: Record<string, number>;
}

const SQRT_DAY = Math.sqrt(86400);
const TAU_VOL = 6 * 3600;
const VOL_STD = 0.3;
const TAU_DRIFT = 3 * 3600;
const DRIFT_STD = 0.003;
const REVERT_RATE = Math.LN2 / (90 * 86400);

// Hourly volatility profile (UTC), normalised below so the daily average variance is 1.
const SESSION_RAW = [
  0.6, 0.6, 0.6, 0.65, 0.7, 0.8, 1.0, 1.25, 1.3, 1.25, 1.15, 1.1,
  1.15, 1.35, 1.45, 1.4, 1.25, 1.0, 0.85, 0.75, 0.7, 0.65, 0.6, 0.6,
];
const SESSION_NORM = Math.sqrt(SESSION_RAW.reduce((a, b) => a + b * b, 0) / SESSION_RAW.length);

export function sessionMultiplier(epochSec: number): number {
  const h = ((epochSec / 3600) % 24 + 24) % 24;
  const i = Math.floor(h);
  const f = h - i;
  const a = SESSION_RAW[i] ?? 1;
  const b = SESSION_RAW[(i + 1) % 24] ?? 1;
  return (a + (b - a) * f) / SESSION_NORM;
}

export function initialModelState(): ModelState {
  const majors: Record<string, MajorState> = {};
  for (const s of MAJOR_SYMBOLS) {
    const spec = SPECS[s];
    majors[s] = { logP: Math.log(spec ? spec.startPrice : 1), drift: 0, volLog: 0 };
  }
  return { majors };
}

export function cloneModelState(state: ModelState): ModelState {
  const majors: Record<string, MajorState> = {};
  for (const [k, v] of Object.entries(state.majors)) majors[k] = { ...v };
  return { majors };
}

// Pairwise correlation implied by the factor loadings (idiosyncratic parts independent).
function correlation(a: string, b: string): number {
  if (a === b) return 1;
  const la = FACTOR_LOADINGS[a];
  const lb = FACTOR_LOADINGS[b];
  if (!la || !lb) return 0;
  return la[0] * lb[0] + la[1] * lb[1] + la[2] * lb[2];
}

export class MarketModel {
  state: ModelState;
  volMultiplier = 1;

  constructor(private readonly rng: Rng, state?: ModelState) {
    this.state = state ? cloneModelState(state) : initialModelState();
  }

  /** Mid/bid-side prices for every symbol (majors + derived crosses). */
  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const s of MAJOR_SYMBOLS) out[s] = Math.exp(this.state.majors[s]?.logP ?? 0);
    for (const c of CROSS_DEFS) {
      let p = 1;
      for (const leg of c.legs) p *= (out[leg.symbol] ?? 1) ** leg.w;
      out[c.symbol] = p;
    }
    return out;
  }

  /** Advance the market by `dt` seconds ending at `epochSec + dt`. */
  advance(dt: number, epochSec: number): StepInfo {
    const rng = this.rng;
    const f0 = rng.gaussian();
    const f1 = rng.gaussian();
    const f2 = rng.gaussian();
    const zc = rng.gaussian();
    const session = sessionMultiplier(epochSec + dt / 2);
    const aVol = Math.exp(-dt / TAU_VOL);
    const aDrift = Math.exp(-dt / TAU_DRIFT);
    const sigma: Record<string, number> = {};
    const regime: Record<string, number> = {};
    const variance: Record<string, number> = {};

    for (const sym of MAJOR_SYMBOLS) {
      const st = this.state.majors[sym];
      const spec = SPECS[sym];
      const L = FACTOR_LOADINGS[sym];
      if (!st || !spec || !L) continue;

      st.volLog = st.volLog * aVol + VOL_STD * Math.sqrt(1 - aVol * aVol) * (0.6 * zc + 0.8 * rng.gaussian());
      const v = Math.exp(st.volLog - 0.5 * VOL_STD * VOL_STD);
      st.drift = st.drift * aDrift + DRIFT_STD * Math.sqrt(1 - aDrift * aDrift) * rng.gaussian();

      const sig = (spec.dailyVolPct / 100 / SQRT_DAY) * this.volMultiplier * v * session;
      sigma[sym] = sig;
      regime[sym] = v * session;
      variance[sym] = sig * sig * dt;

      const common = L[0] * f0 + L[1] * f1 + L[2] * f2;
      const idio = Math.sqrt(Math.max(0, 1 - L[0] * L[0] - L[1] * L[1] - L[2] * L[2])) * rng.gaussian();
      const anchor = Math.log(spec.startPrice);
      const revert = -REVERT_RATE * (st.logP - anchor) * dt;
      st.logP += sig * (Math.sqrt(dt) * (common + idio) + st.drift * dt) + revert;
      st.logP = Math.min(anchor + Math.log(1.6), Math.max(anchor + Math.log(0.6), st.logP));
    }

    for (const c of CROSS_DEFS) {
      let varSum = 0;
      let regSum = 0;
      for (const a of c.legs) {
        regSum += regime[a.symbol] ?? 1;
        for (const b of c.legs) {
          varSum +=
            a.w * b.w * (sigma[a.symbol] ?? 0) * (sigma[b.symbol] ?? 0) * correlation(a.symbol, b.symbol) * dt;
        }
      }
      variance[c.symbol] = Math.max(0, varSum);
      regime[c.symbol] = regSum / c.legs.length;
    }
    return { variance, regime };
  }

  /**
   * Generate one OHLC candle of `dt` seconds for every symbol. The path is a random walk
   * from open to close; high and low are sampled from the exact distribution of the
   * extremes of a Brownian bridge, so candles look natural at any resolution.
   */
  stepCandle(dt: number, epochSec: number): Record<string, [number, number, number, number]> {
    const before = this.snapshot();
    const info = this.advance(dt, epochSec);
    const after = this.snapshot();
    const out: Record<string, [number, number, number, number]> = {};
    for (const sym of ALL_SYMBOLS) {
      const o = before[sym] ?? 1;
      const c = after[sym] ?? 1;
      const a = Math.log(o);
      const b = Math.log(c);
      const s2 = info.variance[sym] ?? 0;
      const span = (b - a) * (b - a);
      const dMax = Math.sqrt(span - 2 * s2 * Math.log(1 - this.rng.next()));
      const dMin = Math.sqrt(span - 2 * s2 * Math.log(1 - this.rng.next()));
      const hi = Math.exp(0.5 * (a + b + dMax));
      const lo = Math.exp(0.5 * (a + b - dMin));
      out[sym] = [o, Math.max(hi, o, c), Math.min(lo, o, c), c];
    }
    return out;
  }
}
