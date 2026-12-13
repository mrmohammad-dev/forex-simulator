import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { requiredMargin } from '../../trading/margin';
import { formatMoney, formatNumber } from '../../utils/format';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1 text-xs">
      <span className="text-muted">{label}</span>
      <span className="num font-medium">{value}</span>
    </div>
  );
}

/** Contract specification and trading conditions of the selected instrument. */
export function MarketInfo({ symbol }: { symbol: string }) {
  const { t } = useI18n();
  const spec = SPECS[symbol];
  const trading = useApp((s) => s.trading);
  const quotes = useApp((s) => s.quotes);
  const limits = useApp((s) => s.prefs.lotLimits);
  const minStop = useApp((s) => s.prefs.minStopPips);
  if (!spec || !trading) return null;
  const acc = trading.account;
  const margin = requiredMargin(spec, 1, acc.leverage, acc.currency, quotes);
  return (
    <div className="divide-y divide-line/60 px-3.5 py-2">
      <Row label={t('info.contractSize')} value={`${formatNumber(spec.contractSize, 0)} ${spec.base}`} />
      <Row label={t('info.pipSize')} value={String(spec.pipSize)} />
      <Row label={t('info.digits')} value={String(spec.digits)} />
      <Row label={t('info.marginPerLot')} value={margin.ok ? formatMoney(margin.value, acc.currency) : '—'} />
      <Row label={t('info.swapLong')} value={`${spec.swapLongPips > 0 ? '+' : ''}${spec.swapLongPips} ${t('ticket.pips')}`} />
      <Row label={t('info.swapShort')} value={`${spec.swapShortPips > 0 ? '+' : ''}${spec.swapShortPips} ${t('ticket.pips')}`} />
      <Row label={t('info.lotRange')} value={`${limits.min.toFixed(2)} – ${limits.max}`} />
      <Row label={t('info.minStop')} value={`${minStop} ${t('ticket.pips')}`} />
    </div>
  );
}
