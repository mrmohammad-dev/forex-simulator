import { useMemo } from 'react';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { SPECS } from '../engine/instruments';
import { computeStatistics } from '../trading/statistics';
import { formatDuration, formatMoney, formatNumber, formatPercent } from '../utils/format';
import { BalanceChart } from '../components/chart/BalanceChart';
import { EmptyState, Panel, Pnl, Stat } from '../components/ui/Display';
import { BarChart3 } from '../components/ui/icons';
import { PageContainer } from './layout';

export function StatisticsPage() {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const stats = useMemo(() => (trading ? computeStatistics(trading.closed, trading.account.initialBalance) : null), [trading]);
  if (!trading || !stats) return null;
  const cur = trading.account.currency;
  const m = (v: number) => formatMoney(v, cur);
  const maxAbs = Math.max(1, ...stats.bySymbol.map((s) => Math.abs(s.net)));

  if (stats.totalTrades === 0) {
    return (
      <PageContainer>
        <Panel>
          <EmptyState icon={<BarChart3 size={30} />} text={t('stats.empty')} hint={t('stats.emptyHint')} />
        </Panel>
      </PageContainer>
    );
  }

  return (
    <PageContainer className="space-y-4">
      <Panel title={t('dash.balanceCurve')} bodyClassName="p-2">
        <BalanceChart points={stats.curve.map((p) => ({ time: p.time, balance: p.balance }))} initial={trading.account.initialBalance} height={240} />
      </Panel>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={t('stats.performance')} bodyClassName="grid grid-cols-2 gap-x-4 gap-y-4 p-3.5">
          <Stat label={t('stats.netProfit')} value={<Pnl value={stats.netProfit} currency={cur} />} />
          <Stat label={t('stats.totalTrades')} value={String(stats.totalTrades)} />
          <Stat label={t('stats.winRate')} value={formatPercent(stats.winRate, 1)} sub={`${stats.wins} / ${stats.losses}${stats.breakeven ? ` / ${stats.breakeven}` : ''}`} />
          <Stat label={t('stats.profitFactor')} value={stats.profitFactor === null ? '—' : formatNumber(stats.profitFactor, 2)} />
          <Stat label={t('stats.expectancy')} value={<Pnl value={stats.expectancy} currency={cur} />} />
          <Stat label={t('stats.avgHold')} value={formatDuration(stats.avgHoldMs)} />
        </Panel>
        <Panel title={t('stats.winsLosses')} bodyClassName="grid grid-cols-2 gap-x-4 gap-y-4 p-3.5">
          <Stat label={t('stats.grossProfit')} value={<Pnl value={stats.grossProfit} currency={cur} />} />
          <Stat label={t('stats.grossLoss')} value={<Pnl value={stats.grossLoss} currency={cur} />} />
          <Stat label={t('stats.avgWin')} value={<Pnl value={stats.avgWin} currency={cur} />} />
          <Stat label={t('stats.avgLoss')} value={<Pnl value={stats.avgLoss} currency={cur} />} />
          <Stat label={t('stats.largestWin')} value={<Pnl value={stats.largestWin} currency={cur} />} />
          <Stat label={t('stats.largestLoss')} value={<Pnl value={stats.largestLoss} currency={cur} />} />
        </Panel>
        <Panel title={t('stats.risk')} bodyClassName="grid grid-cols-2 gap-x-4 gap-y-4 p-3.5">
          <Stat label={t('stats.maxDrawdown')} value={m(stats.maxDrawdown)} sub={formatPercent(stats.maxDrawdownPct, 2)} tone="text-down" />
          <Stat label={t('stats.costs')} value={m(stats.totalCommission + stats.totalSwap)} sub={`${t('col.commission')} ${m(stats.totalCommission)} · ${t('col.swap')} ${m(stats.totalSwap)}`} />
          <Stat label={t('stats.longs')} value={String(stats.longTrades)} sub={formatPercent(stats.longWinRate, 1)} />
          <Stat label={t('stats.shorts')} value={String(stats.shortTrades)} sub={formatPercent(stats.shortWinRate, 1)} />
        </Panel>
      </div>
      <Panel title={t('stats.byInstrument')} bodyClassName="divide-y divide-line/60">
        {stats.bySymbol.map((s) => (
          <div key={s.symbol} className="flex items-center gap-3 px-3.5 py-2 text-[13px]">
            <span className="num w-20 shrink-0 font-semibold">{SPECS[s.symbol]?.display ?? s.symbol}</span>
            <span className="num w-16 shrink-0 text-muted">{s.trades} {t('stats.trades')}</span>
            <div className="relative h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-raised" dir="ltr">
              <div
                className={`absolute inset-y-0 rounded-full ${s.net >= 0 ? 'bg-up/70' : 'bg-down/70'}`}
                style={{ width: `${(Math.abs(s.net) / maxAbs) * 50}%`, left: s.net >= 0 ? '50%' : `${50 - (Math.abs(s.net) / maxAbs) * 50}%` }}
              />
              <div className="absolute inset-y-0 left-1/2 w-px bg-line" />
            </div>
            <Pnl value={s.net} currency={cur} className="w-24 shrink-0 text-end font-semibold" />
          </div>
        ))}
      </Panel>
    </PageContainer>
  );
}
