import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { ALL_SYMBOLS, SPECS } from '../../engine/instruments';
import { Badge, Change, PriceText } from '../ui/Display';
import { Select } from '../ui/Fields';
import { formatPips, formatPrice } from '../../utils/format';
import { priceToPips } from '../../trading/pips';
import type { TKey } from '../../i18n/translate';

export function regimeKey(regime: number | undefined): TKey {
  if (regime === undefined || regime < 0.8) return 'market.quiet';
  if (regime < 1.2) return 'market.normal';
  if (regime < 1.7) return 'market.active';
  return 'market.volatile';
}

export function InstrumentHeader({ symbol }: { symbol: string }) {
  const { t } = useI18n();
  const spec = SPECS[symbol];
  const q = useApp((s) => s.quotes[symbol]);
  const ref = useApp((s) => s.reference[symbol]);
  const regime = useApp((s) => s.regimes[symbol]);
  const paused = useApp((s) => s.prefs.paused);
  if (!spec || !q) return <div className="h-16 border-b bg-panel" />;
  const change = ref ? q.bid - ref : null;
  const pct = ref && change !== null ? (change / ref) * 100 : null;
  const day = controller.getCurrent(symbol, 'D1');
  const tone = change === null ? '' : change > 0 ? 'text-up' : change < 0 ? 'text-down' : '';
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b bg-panel px-3 py-2">
      <div className="flex items-center gap-2">
        <Select aria-label={t('market.instrument')} className="num h-9 w-32 text-[15px] font-bold" value={symbol} onChange={(e) => controller.selectSymbol(e.target.value)}>
          {ALL_SYMBOLS.map((s) => (
            <option key={s} value={s}>
              {SPECS[s]?.display}
            </option>
          ))}
        </Select>
        <Badge tone="warn">{t('common.simulated')}</Badge>
      </div>
      <div className="flex items-end gap-4">
        <div>
          <div className="text-[10px] font-medium text-muted">Bid</div>
          <PriceText price={q.bid} digits={spec.digits} size="xl" flash tone="text-sell" />
        </div>
        <div>
          <div className="text-[10px] font-medium text-muted">Ask</div>
          <PriceText price={q.ask} digits={spec.digits} size="xl" flash tone="text-buy" />
        </div>
        <div className="pb-1">
          <div className="text-[10px] font-medium text-muted">{t('market.spread')}</div>
          <div className="num text-sm font-semibold">{formatPips(priceToPips(spec, q.ask - q.bid))}</div>
        </div>
      </div>
      <div className="ms-auto flex items-end gap-5 text-xs">
        <div>
          <div className="text-[10px] font-medium text-muted">{t('market.change24h')}</div>
          <div className={`num text-sm font-semibold ${tone}`}>
            {change === null ? '—' : `${change > 0 ? '+' : ''}${formatPips(priceToPips(spec, change))}`} <span className="text-xs">(<Change value={pct} />)</span>
          </div>
        </div>
        {day ? (
          <div className="hidden sm:block">
            <div className="text-[10px] font-medium text-muted">{t('market.dayRange')}</div>
            <div className="num text-sm text-ink/90">
              {formatPrice(day.low, spec.digits)} – {formatPrice(day.high, spec.digits)}
            </div>
          </div>
        ) : null}
        <div className="hidden md:block">
          <div className="text-[10px] font-medium text-muted">{t('market.status')}</div>
          <div className="text-sm font-medium">{paused ? t('sim.paused') : t(regimeKey(regime))}</div>
        </div>
      </div>
    </div>
  );
}
