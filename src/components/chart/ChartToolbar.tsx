import { useState } from 'react';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { TIMEFRAMES, type TimeframeId } from '../../types';
import { Button } from '../ui/Button';
import { SlidersHorizontal } from '../ui/icons';
import { IndicatorMenu } from './IndicatorMenu';

export function ChartToolbar({ timeframe }: { timeframe: TimeframeId }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ind = useApp((s) => s.indicators);
  const active = [ind.sma, ind.ema, ind.bb, ind.rsi, ind.macd].filter((i) => i.enabled).length;
  return (
    <div className="flex items-center gap-2 border-b bg-panel px-2 py-1.5">
      <div className="no-scrollbar flex min-w-0 flex-1 gap-0.5 overflow-x-auto" role="tablist" aria-label={t('chart.timeframe')}>
        {TIMEFRAMES.map((tf) => (
          <button
            key={tf.id}
            role="tab"
            aria-selected={tf.id === timeframe}
            onClick={() => controller.setTimeframe(tf.id)}
            className={`h-8 min-w-10 shrink-0 rounded-md px-2.5 text-xs font-semibold transition-colors ${
              tf.id === timeframe ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-raised hover:text-ink'
            }`}
          >
            {tf.id}
          </button>
        ))}
      </div>
      <Button size="sm" onClick={() => setOpen(true)} className="shrink-0">
        <SlidersHorizontal size={14} />
        <span>{t('chart.indicators')}</span>
        {active > 0 ? <span className="num rounded-full bg-accent px-1.5 text-[10px] font-bold text-white">{active}</span> : null}
      </Button>
      {open ? <IndicatorMenu onClose={() => setOpen(false)} /> : null}
    </div>
  );
}
