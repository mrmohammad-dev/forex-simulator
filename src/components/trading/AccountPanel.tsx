import { useMemo } from 'react';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { formatMoney, formatPercent } from '../../utils/format';
import { Pnl, Stat } from '../ui/Display';

/** Balance, equity, margin and P/L figures for the active profile. */
export function AccountPanel({ columns = 4 }: { columns?: 2 | 4 }) {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const m = useApp((s) => s.metrics);
  const realized = useMemo(() => (trading ? trading.closed.reduce((a, c) => a + c.net, 0) : 0), [trading]);
  if (!trading) return null;
  const cur = trading.account.currency;
  const na = <span className="text-muted">—</span>;
  const levelTone = m?.marginLevel == null ? undefined : m.marginLevel < 100 ? 'text-down' : m.marginLevel < 200 ? 'text-warn' : 'text-up';
  return (
    <div className={`grid gap-x-4 gap-y-4 p-3.5 ${columns === 4 ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'}`}>
      <Stat label={t('account.balance')} value={formatMoney(trading.account.balance, cur)} />
      <Stat label={t('account.equity')} value={m ? formatMoney(m.equity, cur) : na} />
      <Stat label={t('account.usedMargin')} value={m ? formatMoney(m.usedMargin, cur) : na} />
      <Stat label={t('account.freeMargin')} value={m ? formatMoney(m.freeMargin, cur) : na} tone={m && m.freeMargin < 0 ? 'text-down' : undefined} />
      <Stat label={t('account.marginLevel')} value={m ? (m.marginLevel === null ? '—' : formatPercent(m.marginLevel, 1)) : na} tone={levelTone} />
      <Stat label={t('account.floatingPnl')} value={m ? <Pnl value={m.floatingPnl} currency={cur} /> : na} />
      <Stat label={t('account.realizedPnl')} value={<Pnl value={realized} currency={cur} />} />
      <Stat label={t('account.leverage')} value={`1:${trading.account.leverage}`} sub={`${trading.account.name} · ${cur}`} />
    </div>
  );
}
