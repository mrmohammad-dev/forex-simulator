import { useEffect, useMemo, useRef } from 'react';
import type { TimeframeId } from '../../types';
import { appStore, useApp } from '../../store/appStore';
import { controller } from '../../app/controller';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { ChartController, COLORS, type ChartLine } from '../../chart/ChartController';

const ORDER_TITLE = { BUY_LIMIT: 'BUY LIMIT', SELL_LIMIT: 'SELL LIMIT', BUY_STOP: 'BUY STOP', SELL_STOP: 'SELL STOP' } as const;

export function PriceChart({ symbol, timeframe }: { symbol: string; timeframe: TimeframeId }) {
  const { t } = useI18n();
  const mainRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ChartController | null>(null);

  const indicators = useApp((s) => s.indicators);
  const showBidAsk = useApp((s) => s.prefs.showBidAsk);
  const showLines = useApp((s) => s.prefs.showPositionLines);
  const positions = useApp((s) => s.trading?.positions);
  const orders = useApp((s) => s.trading?.orders);
  const spec = SPECS[symbol];
  const simulated = t('common.simulated');

  // create / destroy the chart once
  useEffect(() => {
    if (!mainRef.current || !rsiRef.current || !macdRef.current) return;
    const c = new ChartController({ main: mainRef.current, rsi: rsiRef.current, macd: macdRef.current });
    chartRef.current = c;
    return () => {
      c.destroy();
      chartRef.current = null;
    };
  }, []);

  // load candles whenever the instrument or timeframe changes
  useEffect(() => {
    const c = chartRef.current;
    if (!c || !spec) return;
    c.setInstrument(spec, `${spec.display} · ${timeframe} · ${simulated}`);
    c.setData(controller.getSeries(symbol, timeframe));
  }, [symbol, timeframe, spec, simulated]);

  useEffect(() => {
    chartRef.current?.setIndicators(indicators);
  }, [indicators, symbol, timeframe]);

  useEffect(() => {
    chartRef.current?.setShowBidAsk(showBidAsk);
  }, [showBidAsk, symbol]);

  // live updates (one cheap callback per published simulation step)
  useEffect(() => {
    let last = -1;
    const run = () => {
      const s = appStore.get();
      if (s.tick === last) return;
      last = s.tick;
      const c = chartRef.current;
      if (!c) return;
      const cur = controller.getCurrent(symbol, timeframe);
      if (cur) c.updateLast(cur);
      const q = s.quotes[symbol];
      if (q) c.setQuote(q.bid, q.ask);
    };
    run();
    return appStore.subscribe(run);
  }, [symbol, timeframe, showBidAsk]);

  // entry / stop-loss / take-profit lines of open positions and pending orders
  const lines = useMemo<ChartLine[]>(() => {
    if (!showLines) return [];
    const out: ChartLine[] = [];
    for (const p of positions ?? []) {
      if (p.symbol !== symbol) continue;
      out.push({ key: `p${p.ticket}`, price: p.openPrice, color: p.side === 'BUY' ? COLORS.bid : COLORS.down, title: `#${p.ticket} ${p.side} ${p.lots.toFixed(2)}` });
      if (p.sl !== null) out.push({ key: `psl${p.ticket}`, price: p.sl, color: COLORS.down, title: `SL #${p.ticket}`, dashed: true });
      if (p.tp !== null) out.push({ key: `ptp${p.ticket}`, price: p.tp, color: COLORS.up, title: `TP #${p.ticket}`, dashed: true });
    }
    for (const o of orders ?? []) {
      if (o.symbol !== symbol || o.status !== 'PENDING') continue;
      out.push({ key: `o${o.ticket}`, price: o.price, color: '#8190a8', title: `#${o.ticket} ${ORDER_TITLE[o.kind]}`, dashed: true });
      if (o.sl !== null) out.push({ key: `osl${o.ticket}`, price: o.sl, color: COLORS.down, title: `SL #${o.ticket}`, dashed: true });
      if (o.tp !== null) out.push({ key: `otp${o.ticket}`, price: o.tp, color: COLORS.up, title: `TP #${o.ticket}`, dashed: true });
    }
    return out;
  }, [positions, orders, symbol, showLines]);

  useEffect(() => {
    chartRef.current?.setLines(lines);
  }, [lines, symbol, timeframe]);

  const legend: { label: string; color: string }[] = [];
  if (indicators.sma.enabled) legend.push({ label: `SMA ${indicators.sma.period}`, color: COLORS.sma });
  if (indicators.ema.enabled) legend.push({ label: `EMA ${indicators.ema.period}`, color: COLORS.ema });
  if (indicators.bb.enabled) legend.push({ label: `BB ${indicators.bb.period}, ${indicators.bb.mult}`, color: COLORS.bb });

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-canvas" dir="ltr">
      <div ref={mainRef} className="min-h-0 flex-1" />
      <div ref={rsiRef} className={indicators.rsi.enabled ? 'h-24 shrink-0 border-t sm:h-28' : 'hidden'} />
      <div ref={macdRef} className={indicators.macd.enabled ? 'h-24 shrink-0 border-t sm:h-28' : 'hidden'} />
      {legend.length > 0 ? (
        <div className="pointer-events-none absolute start-2 top-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-medium">
          {legend.map((l) => (
            <span key={l.label} className="flex items-center gap-1 text-muted">
              <span className="inline-block h-0.5 w-3 rounded" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
