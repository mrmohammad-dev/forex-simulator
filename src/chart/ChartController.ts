import {
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type DeepPartial,
  type ChartOptions,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LogicalRange,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle, IndicatorSettings, InstrumentSpec } from '../types';
import { bollinger, ema, macd, rsi, sma, type Series } from '../indicators';

/**
 * Imperative wrapper around TradingView Lightweight Charts (v4).
 * Main pane: candlesticks, bid/ask lines, position lines and overlay indicators (SMA, EMA, Bollinger).
 * Optional extra panes (own chart instances with a synchronised time scale): RSI and MACD.
 * All indicators are computed locally from the candle array.
 */

export interface ChartLine {
  key: string;
  price: number;
  color: string;
  title: string;
  dashed?: boolean;
}

export const COLORS = {
  bg: '#0b101a',
  text: '#8190a8',
  grid: '#141c2b',
  border: '#243148',
  up: '#2fc59b',
  down: '#ef5a74',
  bid: '#5b8cff',
  ask: '#f2b44a',
  sma: '#f2b44a',
  ema: '#b07cff',
  bb: '#5b8cff',
  rsi: '#8ab4ff',
  macd: '#5b8cff',
  signal: '#f2b44a',
} as const;

interface Pane {
  chart: IChartApi;
  dispose: () => void;
}

interface Elements {
  main: HTMLElement;
  rsi: HTMLElement;
  macd: HTMLElement;
}

const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Tahoma, sans-serif';

function baseOptions(extra: DeepPartial<ChartOptions> = {}): DeepPartial<ChartOptions> {
  return {
    layout: { background: { type: ColorType.Solid, color: COLORS.bg }, textColor: COLORS.text, fontFamily: FONT, fontSize: 11 },
    grid: { vertLines: { color: COLORS.grid }, horzLines: { color: COLORS.grid } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: '#56647d', labelBackgroundColor: '#243148' },
      horzLine: { color: '#56647d', labelBackgroundColor: '#243148' },
    },
    rightPriceScale: { borderColor: COLORS.border, minimumWidth: 66, scaleMargins: { top: 0.08, bottom: 0.08 } },
    timeScale: { borderColor: COLORS.border, timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 7, minBarSpacing: 1.2 },
    handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
    handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    ...extra,
  };
}

const t = (c: Candle) => c.time as UTCTimestamp;

function lineData(candles: Candle[], values: Series): ({ time: UTCTimestamp; value: number } | { time: UTCTimestamp })[] {
  const out: ({ time: UTCTimestamp; value: number } | { time: UTCTimestamp })[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i] as Candle;
    const v = values[i];
    out.push(v === null || v === undefined ? { time: t(c) } : { time: t(c), value: v });
  }
  return out;
}

export class ChartController {
  private main: IChartApi;
  private candleSeries: ISeriesApi<'Candlestick'>;
  private candles: Candle[] = [];
  private spec: InstrumentSpec | null = null;
  private ind: IndicatorSettings | null = null;
  private showBidAsk = true;
  private bidLine: IPriceLine | null = null;
  private askLine: IPriceLine | null = null;
  private lines = new Map<string, { line: IPriceLine; price: number; title: string; color: string }>();
  private mainObserver: ResizeObserver | null = null;
  private syncing = false;
  private disposed = false;

  private smaS: ISeriesApi<'Line'> | null = null;
  private emaS: ISeriesApi<'Line'> | null = null;
  private bbU: ISeriesApi<'Line'> | null = null;
  private bbM: ISeriesApi<'Line'> | null = null;
  private bbL: ISeriesApi<'Line'> | null = null;

  private rsiPane: Pane | null = null;
  private rsiS: ISeriesApi<'Line'> | null = null;
  private macdPane: Pane | null = null;
  private macdLine: ISeriesApi<'Line'> | null = null;
  private macdSig: ISeriesApi<'Line'> | null = null;
  private macdHist: ISeriesApi<'Histogram'> | null = null;

  constructor(private readonly el: Elements) {
    this.main = createChart(el.main, baseOptions({
      watermark: { visible: true, text: 'SIMULATED', color: 'rgba(129,144,168,0.10)', fontSize: 30, horzAlign: 'center', vertAlign: 'center' },
    }));
    this.candleSeries = this.main.addCandlestickSeries({
      upColor: COLORS.up,
      downColor: COLORS.down,
      wickUpColor: COLORS.up,
      wickDownColor: COLORS.down,
      borderVisible: false,
      priceLineVisible: false,
      lastValueVisible: false,
    });
    this.mainObserver = this.observe(el.main, this.main);
  }

  // ------------------------------------------------------------------ sizing / sync
  private observe(el: HTMLElement, chart: IChartApi): ResizeObserver | null {
    if (typeof ResizeObserver === 'undefined') {
      chart.resize(el.clientWidth || 300, el.clientHeight || 200);
      return null;
    }
    const ro = new ResizeObserver(() => {
      if (this.disposed) return;
      const w = Math.floor(el.clientWidth);
      const h = Math.floor(el.clientHeight);
      if (w > 0 && h > 0) chart.resize(w, h);
    });
    ro.observe(el);
    return ro;
  }

  /** Keep the visible range of `b` in step with `a`. Returns an unsubscribe function. */
  private link(a: IChartApi, b: IChartApi): () => void {
    const handler = (range: LogicalRange | null) => {
      if (!range || this.syncing || this.disposed) return;
      this.syncing = true;
      try {
        b.timeScale().setVisibleLogicalRange(range);
      } catch {
        /* the other chart was removed */
      } finally {
        this.syncing = false;
      }
    };
    a.timeScale().subscribeVisibleLogicalRangeChange(handler);
    return () => {
      try {
        a.timeScale().unsubscribeVisibleLogicalRangeChange(handler);
      } catch {
        /* chart already removed */
      }
    };
  }

  private makePane(container: HTMLElement): Pane {
    const chart = createChart(container, baseOptions({ timeScale: { visible: false, rightOffset: 6, barSpacing: 7, minBarSpacing: 1.2 } }));
    const ro = this.observe(container, chart);
    const off1 = this.link(this.main, chart);
    const off2 = this.link(chart, this.main);
    const range = this.main.timeScale().getVisibleLogicalRange();
    if (range) chart.timeScale().setVisibleLogicalRange(range);
    return {
      chart,
      dispose: () => {
        off1();
        off2();
        ro?.disconnect();
        try {
          chart.remove();
        } catch {
          /* ignore */
        }
      },
    };
  }

  // ------------------------------------------------------------------ instrument / data
  setInstrument(spec: InstrumentSpec, label: string): void {
    this.spec = spec;
    this.candleSeries.applyOptions({
      priceFormat: { type: 'price', precision: spec.digits, minMove: spec.pipSize / 10 },
    });
    this.main.applyOptions({ watermark: { visible: true, text: label, color: 'rgba(129,144,168,0.10)', fontSize: 30, horzAlign: 'center', vertAlign: 'center' } });
    this.removeBidAsk();
  }

  setData(candles: Candle[]): void {
    this.candles = candles.slice();
    this.candleSeries.setData(
      this.candles.map((c) => ({ time: t(c), open: c.open, high: c.high, low: c.low, close: c.close })),
    );
    this.rebuildIndicators();
    this.main.timeScale().resetTimeScale();
  }

  /** Replace or append the forming candle. */
  updateLast(c: Candle): void {
    const last = this.candles[this.candles.length - 1];
    if (!last || c.time > last.time) this.candles.push(c);
    else if (c.time === last.time) this.candles[this.candles.length - 1] = c;
    else return;
    this.candleSeries.update({ time: t(c), open: c.open, high: c.high, low: c.low, close: c.close });
    this.updateIndicatorsLast();
  }

  // ------------------------------------------------------------------ bid / ask and position lines
  setShowBidAsk(show: boolean): void {
    this.showBidAsk = show;
    if (!show) this.removeBidAsk();
  }

  private removeBidAsk(): void {
    if (this.bidLine) this.candleSeries.removePriceLine(this.bidLine);
    if (this.askLine) this.candleSeries.removePriceLine(this.askLine);
    this.bidLine = null;
    this.askLine = null;
  }

  setQuote(bid: number, ask: number): void {
    if (!this.showBidAsk) return;
    if (!this.bidLine) {
      this.bidLine = this.candleSeries.createPriceLine({ price: bid, color: COLORS.bid, lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: 'BID' });
    } else {
      this.bidLine.applyOptions({ price: bid });
    }
    if (!this.askLine) {
      this.askLine = this.candleSeries.createPriceLine({ price: ask, color: COLORS.ask, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'ASK' });
    } else {
      this.askLine.applyOptions({ price: ask });
    }
  }

  setLines(next: ChartLine[]): void {
    const keep = new Set(next.map((l) => l.key));
    for (const [key, entry] of this.lines) {
      if (!keep.has(key)) {
        this.candleSeries.removePriceLine(entry.line);
        this.lines.delete(key);
      }
    }
    for (const l of next) {
      const cur = this.lines.get(l.key);
      if (cur) {
        if (cur.price !== l.price || cur.title !== l.title || cur.color !== l.color) {
          cur.line.applyOptions({ price: l.price, title: l.title, color: l.color });
          cur.price = l.price;
          cur.title = l.title;
          cur.color = l.color;
        }
      } else {
        const line = this.candleSeries.createPriceLine({
          price: l.price,
          color: l.color,
          lineWidth: 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: l.title,
        });
        this.lines.set(l.key, { line, price: l.price, title: l.title, color: l.color });
      }
    }
  }

  // ------------------------------------------------------------------ indicators
  setIndicators(ind: IndicatorSettings): void {
    this.ind = ind;
    this.rebuildIndicators();
  }

  private overlay(color: string, width: 1 | 2, style: LineStyle = LineStyle.Solid): ISeriesApi<'Line'> {
    return this.main.addLineSeries({ color, lineWidth: width, lineStyle: style, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
  }

  private dropSeries<T>(chart: IChartApi | null, s: T | null): null {
    if (chart && s) {
      try {
        chart.removeSeries(s as unknown as ISeriesApi<'Line'>);
      } catch {
        /* already removed */
      }
    }
    return null;
  }

  private rebuildIndicators(): void {
    const ind = this.ind;
    if (!ind || this.disposed) return;
    const closes = this.candles.map((c) => c.close);

    // --- overlays on the main pane
    if (ind.sma.enabled) {
      this.smaS ??= this.overlay(COLORS.sma, 2);
      this.smaS.setData(lineData(this.candles, sma(closes, ind.sma.period)));
    } else this.smaS = this.dropSeries(this.main, this.smaS);

    if (ind.ema.enabled) {
      this.emaS ??= this.overlay(COLORS.ema, 2);
      this.emaS.setData(lineData(this.candles, ema(closes, ind.ema.period)));
    } else this.emaS = this.dropSeries(this.main, this.emaS);

    if (ind.bb.enabled) {
      this.bbU ??= this.overlay(COLORS.bb, 1);
      this.bbM ??= this.overlay(COLORS.bb, 1, LineStyle.Dotted);
      this.bbL ??= this.overlay(COLORS.bb, 1);
      const b = bollinger(closes, ind.bb.period, ind.bb.mult);
      this.bbU.setData(lineData(this.candles, b.upper));
      this.bbM.setData(lineData(this.candles, b.middle));
      this.bbL.setData(lineData(this.candles, b.lower));
    } else {
      this.bbU = this.dropSeries(this.main, this.bbU);
      this.bbM = this.dropSeries(this.main, this.bbM);
      this.bbL = this.dropSeries(this.main, this.bbL);
    }

    // --- RSI pane
    if (ind.rsi.enabled) {
      if (!this.rsiPane) {
        this.rsiPane = this.makePane(this.el.rsi);
        this.rsiS = this.rsiPane.chart.addLineSeries({
          color: COLORS.rsi,
          lineWidth: 2,
          priceLineVisible: false,
          lastValueVisible: true,
          priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
          autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }),
        });
        for (const level of [30, 70]) {
          this.rsiS.createPriceLine({ price: level, color: '#56647d', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: false, title: '' });
        }
      }
      this.rsiS?.setData(lineData(this.candles, rsi(closes, ind.rsi.period)));
    } else if (this.rsiPane) {
      this.rsiPane.dispose();
      this.rsiPane = null;
      this.rsiS = null;
    }

    // --- MACD pane
    if (ind.macd.enabled) {
      const digits = this.spec ? this.spec.digits + 1 : 6;
      if (!this.macdPane) {
        this.macdPane = this.makePane(this.el.macd);
        const chart = this.macdPane.chart;
        const fmt = { type: 'price' as const, precision: digits, minMove: 10 ** -digits };
        this.macdHist = chart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false, priceFormat: fmt });
        this.macdLine = chart.addLineSeries({ color: COLORS.macd, lineWidth: 2, priceLineVisible: false, lastValueVisible: false, priceFormat: fmt });
        this.macdSig = chart.addLineSeries({ color: COLORS.signal, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, priceFormat: fmt });
      }
      const m = macd(closes, ind.macd.fast, ind.macd.slow, ind.macd.signal);
      this.macdLine?.setData(lineData(this.candles, m.macd));
      this.macdSig?.setData(lineData(this.candles, m.signal));
      this.macdHist?.setData(this.histData(m.histogram));
    } else if (this.macdPane) {
      this.macdPane.dispose();
      this.macdPane = null;
      this.macdLine = null;
      this.macdSig = null;
      this.macdHist = null;
    }
  }

  private histData(values: Series): ({ time: UTCTimestamp; value: number; color: string } | { time: UTCTimestamp })[] {
    const out: ({ time: UTCTimestamp; value: number; color: string } | { time: UTCTimestamp })[] = [];
    for (let i = 0; i < this.candles.length; i++) {
      const c = this.candles[i] as Candle;
      const v = values[i];
      out.push(v === null || v === undefined ? { time: t(c) } : { time: t(c), value: v, color: v >= 0 ? 'rgba(47,197,155,0.55)' : 'rgba(239,90,116,0.55)' });
    }
    return out;
  }

  /** Cheap incremental refresh: recompute and push only the newest point of every indicator. */
  private updateIndicatorsLast(): void {
    const ind = this.ind;
    const n = this.candles.length;
    if (!ind || n === 0) return;
    const last = this.candles[n - 1] as Candle;
    const closes = this.candles.map((c) => c.close);
    const push = (s: ISeriesApi<'Line'> | null, values: Series) => {
      const v = values[n - 1];
      if (s && v !== null && v !== undefined) s.update({ time: t(last), value: v });
    };
    if (this.smaS) push(this.smaS, sma(closes, ind.sma.period));
    if (this.emaS) push(this.emaS, ema(closes, ind.ema.period));
    if (this.bbU && this.bbM && this.bbL) {
      const b = bollinger(closes, ind.bb.period, ind.bb.mult);
      push(this.bbU, b.upper);
      push(this.bbM, b.middle);
      push(this.bbL, b.lower);
    }
    if (this.rsiS) push(this.rsiS, rsi(closes, ind.rsi.period));
    if (this.macdLine && this.macdSig && this.macdHist) {
      const m = macd(closes, ind.macd.fast, ind.macd.slow, ind.macd.signal);
      push(this.macdLine, m.macd);
      push(this.macdSig, m.signal);
      const h = m.histogram[n - 1];
      if (h !== null && h !== undefined) {
        this.macdHist.update({ time: t(last), value: h, color: h >= 0 ? 'rgba(47,197,155,0.55)' : 'rgba(239,90,116,0.55)' });
      }
    }
  }

  resetView(): void {
    this.main.timeScale().resetTimeScale();
    this.main.priceScale('right').applyOptions({ autoScale: true });
  }

  destroy(): void {
    this.disposed = true;
    this.rsiPane?.dispose();
    this.macdPane?.dispose();
    this.rsiPane = null;
    this.macdPane = null;
    this.mainObserver?.disconnect();
    this.mainObserver = null;
    try {
      this.main.remove();
    } catch {
      /* ignore */
    }
  }
}
