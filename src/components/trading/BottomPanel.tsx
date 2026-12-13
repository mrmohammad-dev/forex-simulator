import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { AccountPanel } from './AccountPanel';
import { HistoryTable, TransactionsTable } from './HistoryTable';
import { OrdersTable } from './OrdersTable';
import { PositionsTable } from './PositionsTable';

type Tab = 'positions' | 'orders' | 'history' | 'account' | 'transactions';

/** Terminal bottom panel: positions, pending orders, closed trades, account info, transactions. */
export function BottomPanel() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>('positions');
  const trading = useApp((s) => s.trading);
  const pending = useMemo(() => (trading ? trading.orders.filter((o) => o.status === 'PENDING') : []), [trading]);
  if (!trading) return null;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'positions', label: t('nav.positions'), count: trading.positions.length },
    { id: 'orders', label: t('nav.orders'), count: pending.length },
    { id: 'history', label: t('tab.closed'), count: trading.closed.length },
    { id: 'account', label: t('tab.account') },
    { id: 'transactions', label: t('tab.transactions') },
  ];
  return (
    <div className="flex h-full min-h-0 flex-col bg-panel">
      <div className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto border-b px-2" role="tablist">
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => setTab(x.id)}
            className={`relative flex h-10 shrink-0 items-center gap-1.5 px-3 text-[13px] font-medium transition-colors ${tab === x.id ? 'text-ink' : 'text-muted hover:text-ink'}`}
          >
            {x.label}
            {x.count ? <span className="num rounded-full bg-raised-2 px-1.5 text-[10px] font-semibold text-muted">{x.count}</span> : null}
            {tab === x.id ? <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" /> : null}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'positions' ? <PositionsTable positions={trading.positions} /> : null}
        {tab === 'orders' ? <OrdersTable orders={pending} /> : null}
        {tab === 'history' ? <HistoryTable trades={trading.closed} /> : null}
        {tab === 'account' ? <AccountPanel /> : null}
        {tab === 'transactions' ? <TransactionsTable transactions={trading.transactions} /> : null}
      </div>
    </div>
  );
}
