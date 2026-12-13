import { useMemo } from 'react';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { navigate } from '../hooks/useRoute';
import { formatMoney, formatPercent } from '../utils/format';
import { BalanceChart } from '../components/chart/BalanceChart';
import { MarketWatchTable } from '../components/market/MarketWatchTable';
import { AccountPanel } from '../components/trading/AccountPanel';
import { PositionsTable } from '../components/trading/PositionsTable';
import { Button } from '../components/ui/Button';
import { Badge, EmptyState, Panel, Pnl } from '../components/ui/Display';
import { Info, TrendingUp } from '../components/ui/icons';
import { PageContainer } from './layout';

export function DashboardPage() {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const metrics = useApp((s) => s.metrics);
  const watchlist = useApp((s) => s.watchlist);
  const points = useMemo(() => {
    if (!trading) return [];
    return [...trading.closed].sort((a, b) => a.closeTime - b.closeTime).reduce<{ time: number; balance: number }[]>((acc, c) => {
      const prev = acc.length > 0 ? (acc[acc.length - 1] as { balance: number }).balance : trading.account.initialBalance;
      acc.push({ time: c.closeTime, balance: prev + c.net });
      return acc;
    }, []);
  }, [trading]);
  if (!trading) return null;
  const acc = trading.account;
  const totalReturn = ((acc.balance - acc.initialBalance) / acc.initialBalance) * 100;

  return (
    <PageContainer className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" bodyClassName="p-0">
          <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-4">
            <div>
              <div className="text-xs font-medium text-muted">{t('account.equity')}</div>
              <div className="num text-3xl font-bold tracking-tight">{metrics ? formatMoney(metrics.equity, acc.currency) : '—'}</div>
              <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                <span>{acc.name}</span>
                <Badge tone={totalReturn >= 0 ? 'up' : 'down'}>{formatPercent(totalReturn, 2, true)}</Badge>
              </div>
            </div>
            {metrics ? (
              <div className="text-end">
                <div className="text-xs font-medium text-muted">{t('account.floatingPnl')}</div>
                <Pnl value={metrics.floatingPnl} currency={acc.currency} className="text-xl font-semibold" />
              </div>
            ) : null}
          </div>
          <AccountPanel />
        </Panel>

        <Panel title={t('dash.balanceCurve')} bodyClassName="p-2">
          {points.length > 0 ? (
            <BalanceChart points={points} initial={acc.initialBalance} height={200} />
          ) : (
            <EmptyState icon={<TrendingUp size={26} />} text={t('dash.noTradesYet')} hint={t('dash.noTradesHint')} />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title={t('nav.positions')}
          className="lg:col-span-2"
          right={
            <Button size="sm" variant="ghost" onClick={() => navigate('positions')}>
              {t('common.viewAll')}
            </Button>
          }
        >
          <PositionsTable positions={trading.positions.slice(0, 6)} compact />
        </Panel>
        <Panel
          title={t('nav.market')}
          right={
            <Button size="sm" variant="ghost" onClick={() => navigate('market')}>
              {t('common.viewAll')}
            </Button>
          }
        >
          <MarketWatchTable symbols={watchlist.slice(0, 6)} editing={false} compact />
        </Panel>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-warn/30 bg-warn/10 p-3.5 text-[13px] leading-relaxed text-ink/90">
        <Info size={16} className="mt-0.5 shrink-0 text-warn" />
        <p>{t('common.disclaimer')}</p>
      </div>
    </PageContainer>
  );
}
