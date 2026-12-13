import type { Candle, QuoteBook, TimeframeId } from '../types';
import { timeframeSeconds } from '../types';
import { Rng, type RngState } from './rng';
import { MarketModel, type ModelState } from './model';
import { ALL_SYMBOLS, SPECS } from './instruments';
import { spreadPrice, makeQuote } from './spread';
import {
  applyTick,
  buildSeries,
  currentCandle,
  openPriceAt,
  type SymbolCandles,
} from './candles';
import { generateHistory, generateHistoryAsync } from './history';
import { roundTo } from '../utils/math';

export interface SimSettings {
  volatilityMultiplier: number;
  dynamicSpread: boolean;
  spreads: Record<string, number>; // pips overrides
}

export const DEFAULT_SIM_SETTINGS: SimSettings = {
  volatilityMultiplier: 1,
  dynamicSpread: false,
  spreads: {},
};

export interface SimSnapshot {
  version: 1;
  seed: number;
  simTime: number; // seconds
  rng: RngState;
  model: ModelState;
}

export interface StepResult {
  time: number; // seconds
  touched: Map<string, number[]>; // symbol -> modified tier indices (only when a minute completed)
  dayRolled: boolean;
}

/**
 * Orchestrates the synthetic market: price model, candle store, spreads and quotes.
 * One `step()` advances simulated time by a small tick (1 s by default).
 */
export class MarketSimulator {
  quotes: QuoteBook = {};
  regimes: Record<string, number> = {};
  private model: MarketModel;
  private settings: SimSettings;

  private constructor(
    public readonly seed: number,
    private readonly rng: Rng,
    model: MarketModel,
    public candles: Record<string, SymbolCandles>,
    public simTime: number,
    settings: SimSettings,
  ) {
    this.model = model;
    this.settings = { ...settings, spreads: { ...settings.spreads } };
    this.model.volMultiplier = settings.volatilityMultiplier;
    this.refreshQuotes(simTime, {});
  }

  /** First launch: deterministic history for `seed`, ending at `nowSec`. */
  static create(seed: number, nowSec: number, settings: SimSettings = DEFAULT_SIM_SETTINGS): MarketSimulator {
    const hist = generateHistory(seed, nowSec);
    const rng = hist.rng;
    const model = new MarketModel(rng, hist.model);
    return new MarketSimulator(seed, rng, model, hist.candles, hist.endTime, settings);
  }

  /** First-launch factory that keeps the browser responsive. */
  static async createAsync(
    seed: number,
    nowSec: number,
    settings: SimSettings = DEFAULT_SIM_SETTINGS,
    onProgress?: (progress: number) => void,
  ): Promise<MarketSimulator> {
    const hist = await generateHistoryAsync(seed, nowSec, onProgress);
    const rng = hist.rng;
    const model = new MarketModel(rng, hist.model);

    return new MarketSimulator(
      seed, rng, model, hist.candles, hist.endTime, settings
    );
  }

  /** Resume from persisted state. */
  static restore(
    snapshot: SimSnapshot,
    candles: Record<string, SymbolCandles>,
    settings: SimSettings = DEFAULT_SIM_SETTINGS,
  ): MarketSimulator {
    const rng = new Rng(snapshot.seed);
    rng.setState(snapshot.rng);
    const model = new MarketModel(rng, snapshot.model);
    return new MarketSimulator(snapshot.seed, rng, model, candles, snapshot.simTime, settings);
  }

  snapshot(): SimSnapshot {
    return {
      version: 1,
      seed: this.seed,
      simTime: this.simTime,
      rng: this.rng.getState(),
      model: JSON.parse(JSON.stringify(this.model.state)) as ModelState,
    };
  }

  updateSettings(patch: Partial<SimSettings>): void {
    this.settings = {
      ...this.settings,
      ...patch,
      spreads: patch.spreads ? { ...patch.spreads } : this.settings.spreads,
    };
    this.model.volMultiplier = this.settings.volatilityMultiplier;
    this.refreshQuotes(this.simTime, this.regimes);
  }

  /** Advance simulated time by `tickSec` seconds (one price update). */
  step(tickSec = 1): StepResult {
    const prev = this.simTime;
    this.simTime = prev + tickSec;
    const info = this.model.advance(tickSec, this.simTime);
    const prices = this.model.snapshot();
    const touched = new Map<string, number[]>();
    this.regimes = info.regime;
    for (const sym of ALL_SYMBOLS) {
      const spec = SPECS[sym];
      const sc = this.candles[sym];
      const raw = prices[sym];
      if (!spec || !sc || raw === undefined) continue;
      const bid = roundTo(raw, spec.digits);
      const t = applyTick(sc, this.simTime, bid);
      if (t.length > 0) touched.set(sym, t);
    }
    this.refreshQuotes(this.simTime, info.regime, prices);
    return {
      time: this.simTime,
      touched,
      dayRolled: Math.floor(prev / 86400) !== Math.floor(this.simTime / 86400),
    };
  }

  private refreshQuotes(timeSec: number, regime: Record<string, number>, prices?: Record<string, number>): void {
    const px = prices ?? this.model.snapshot();
    const quotes: QuoteBook = {};
    for (const sym of ALL_SYMBOLS) {
      const spec = SPECS[sym];
      const raw = px[sym];
      if (!spec || raw === undefined) continue;
      const pips = this.settings.spreads[sym] ?? spec.defaultSpreadPips;
      const sp = spreadPrice(spec, pips, regime[sym] ?? 1, this.settings.dynamicSpread);
      quotes[sym] = makeQuote(spec, raw, sp, timeSec * 1000);
    }
    this.quotes = quotes;
  }

  getSeries(symbol: string, tf: TimeframeId): Candle[] {
    const sc = this.candles[symbol];
    return sc ? buildSeries(sc, timeframeSeconds(tf)) : [];
  }

  getCurrent(symbol: string, tf: TimeframeId): Candle | null {
    const sc = this.candles[symbol];
    return sc ? currentCandle(sc, timeframeSeconds(tf)) : null;
  }

  /** Bid price about 24 simulated hours ago, for the daily change columns. */
  reference24h(symbol: string): number | null {
    const sc = this.candles[symbol];
    return sc ? openPriceAt(sc, this.simTime - 86400) : null;
  }
}
