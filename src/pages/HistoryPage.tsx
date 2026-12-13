import { useMemo, useState } from 'react';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { ALL_SYMBOLS, SPECS } from '../engine/instruments';
import { HistoryTable, TransactionsTable } from '../components/trading/HistoryTable';
import { ToolbarRow } from '../components/trading/shared';
import { Panel, Pnl, Stat } from '../components/ui/Display';
import { Segmented, Select } from '../components/ui/Fields';
import { formatPercent } from '../utils/format';
import { PageContainer } from './layout';

type View = 'trades' | 'transactions';
const PERIODS = { all: 0, d1: 86_400_000, d7: 7 * 86_400_000, d30: 30 * 86_400_000 } as const;

export function HistoryPage() {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const simTime = useApp((s) => s.simTime);
  const [view, setView] = useState<View>('trades');
  const [symbol, setSymbol] = useState('');
  const [side, setSide] = useState('');
  const [result, setResult] = useState('');
  const [period, setPeriod] = useState<keyof typeof PERIODS>('all');

  const rows = useMemo(() => {
    if (!trading) return [];
    const since = PERIODS[period] > 0 ? simTime - PERIODS[period] : 0;
    return trading.closed.filter(
      (c) =>
        (!symbol || c.symbol === symbol) &&
        (!side || c.side === side) &&
        (!result || (result === 'win' ? c.net > 0 : result === 'loss' ? c.net < 0 : c.net === 0)) &&
        c.closeTime >= since,
    );
  }, [trading, symbol, side, result, period, simTime]);
  if (!trading) return null;

  const net = rows.reduce((a, c) => a + c.net, 0);
  const wins = rows.filter((c) => c.net > 0).length;
  return (
    <PageContainer className="space-y-3">
      <Panel bodyClassName="grid grid-cols-3 gap-4 p-3.5">
        <Stat label={t('history.trades')} value={String(rows.length)} />
        <Stat label={t('history.net')} value={<Pnl value={net} currency={trading.account.currency} />} />
        <Stat label={t('stats.winRate')} value={rows.length ? formatPercent((wins / rows.length) * 100, 1) : '—'} />
      </Panel>
      <Panel>
        <ToolbarRow>
          <Segmented<View>
            size="sm"
            value={view}
            onChange={setView}
            options={[
              { value: 'trades', label: t('tab.closed') },
              { value: 'transactions', label: t('tab.transactions') },
            ]}
          />
          {view === 'trades' ? (
            <>
              <Select aria-label={t('col.instrument')} className="h-8 w-32 text-xs" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
                <option value="">{t('filter.allInstruments')}</option>
                {ALL_SYMBOLS.map((s) => (
                  <option key={s} value={s}>
                    {SPECS[s]?.display}
                  </option>
                ))}
              </Select>
              <Select aria-label={t('col.direction')} className="h-8 w-28 text-xs" value={side} onChange={(e) => setSide(e.target.value)}>
                <option value="">{t('filter.allSides')}</option>
                <option value="BUY">{t('side.BUY')}</option>
                <option value="SELL">{t('side.SELL')}</option>
              </Select>
              <Select aria-label={t('history.result')} className="h-8 w-28 text-xs" value={result} onChange={(e) => setResult(e.target.value)}>
                <option value="">{t('history.result')}</option>
                <option value="win">{t('history.wins')}</option>
                <option value="loss">{t('history.losses')}</option>
                <option value="flat">{t('history.breakeven')}</option>
              </Select>
              <Select aria-label={t('history.period')} className="h-8 w-28 text-xs" value={period} onChange={(e) => setPeriod(e.target.value as keyof typeof PERIODS)}>
                <option value="all">{t('history.allTime')}</option>
                <option value="d1">{t('history.last24h')}</option>
                <option value="d7">{t('history.last7d')}</option>
                <option value="d30">{t('history.last30d')}</option>
              </Select>
            </>
          ) : null}
        </ToolbarRow>
        {view === 'trades' ? <HistoryTable trades={rows} /> : <TransactionsTable transactions={trading.transactions} />}
      </Panel>
    </PageContainer>
  );
}
