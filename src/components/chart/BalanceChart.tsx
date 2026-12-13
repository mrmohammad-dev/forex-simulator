import { useEffect, useRef } from 'react';
import { ColorType, createChart, type IChartApi, type UTCTimestamp } from 'lightweight-charts';

export interface CurvePoint {
  time: number; // ms
  balance: number;
}

/** Balance curve (area chart). Duplicate timestamps are collapsed to the last value. */
export function BalanceChart({ points, initial, height = 220 }: { points: CurvePoint[]; initial: number; height?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const chart = createChart(el, {
      width: el.clientWidth || 300,
      height,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#8190a8', fontSize: 11 },
      grid: { vertLines: { visible: false }, horzLines: { color: '#182236' } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      crosshair: { vertLine: { labelBackgroundColor: '#243148' }, horzLine: { labelBackgroundColor: '#243148' } },
      handleScroll: false,
      handleScale: false,
    });
    chartRef.current = chart;
    const series = chart.addAreaSeries({
      lineColor: '#5b8cff',
      topColor: 'rgba(91,140,255,0.28)',
      bottomColor: 'rgba(91,140,255,0.02)',
      lineWidth: 2,
      priceLineVisible: false,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });
    const data: { time: UTCTimestamp; value: number }[] = [];
    const push = (ms: number, value: number) => {
      const time = Math.floor(ms / 1000) as UTCTimestamp;
      const last = data[data.length - 1];
      if (last && last.time === time) last.value = value;
      else if (!last || time > last.time) data.push({ time, value });
    };
    if (points.length > 0) push((points[0] as CurvePoint).time - 60_000, initial);
    for (const p of points) push(p.time, p.balance);
    series.setData(data);
    chart.timeScale().fitContent();

    const ro = new ResizeObserver(() => {
      const w = Math.floor(el.clientWidth);
      if (w > 0) chart.resize(w, height);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [points, initial, height]);

  return <div ref={ref} dir="ltr" style={{ height }} className="w-full" />;
}
