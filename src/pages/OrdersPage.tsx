import { useMemo, useState } from 'react';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { ALL_SYMBOLS, SPECS } from '../engine/instruments';
import { OrdersTable } from '../components/trading/OrdersTable';
import { ToolbarRow } from '../components/trading/shared';
import { Panel } from '../components/ui/Display';
import { Segmented, Select } from '../components/ui/Fields';
import { PageContainer } from './layout';

type Filter = 'PENDING' | 'ALL' | 'FILLED' | 'CLOSED';

export function OrdersPage() {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [symbol, setSymbol] = useState('');
  const rows = useMemo(() => {
    if (!trading) return [];
    return trading.orders.filter((o) => {
      if (symbol && o.symbol !== symbol) return false;
      if (filter === 'PENDING') return o.status === 'PENDING';
      if (filter === 'FILLED') return o.status === 'FILLED';
      if (filter === 'CLOSED') return o.status === 'CANCELLED' || o.status === 'REJECTED';
      return true;
    });
  }, [trading, filter, symbol]);
  if (!trading) return null;
  return (
    <PageContainer>
      <Panel>
        <ToolbarRow>
          <Segmented<Filter>
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'PENDING', label: t('status.PENDING') },
              { value: 'FILLED', label: t('status.FILLED') },
              { value: 'CLOSED', label: t('orders.cancelledRejected') },
              { value: 'ALL', label: t('filter.all') },
            ]}
          />
          <Select aria-label={t('col.instrument')} className="h-8 w-36 text-xs" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            <option value="">{t('filter.allInstruments')}</option>
            {ALL_SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {SPECS[s]?.display}
              </option>
            ))}
          </Select>
        </ToolbarRow>
        <OrdersTable orders={rows} />
      </Panel>
    </PageContainer>
  );
}
