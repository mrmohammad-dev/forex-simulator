import { useMemo } from 'react';
import type { ClosedTrade, Transaction } from '../../types';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { formatLots, formatMoney, formatPrice, formatSimTime } from '../../utils/format';
import { DataTable, type Column } from '../ui/DataTable';
import { Badge, EmptyState, Pnl } from '../ui/Display';
import { History, Wallet } from '../ui/icons';
import { SideCell, SymbolCell, useCurrency } from './shared';
import type { TKey } from '../../i18n/translate';

export function HistoryTable({ trades }: { trades: ClosedTrade[] }) {
  const { t } = useI18n();
  const currency = useCurrency();
  const columns = useMemo<Column<ClosedTrade>[]>(
    () => [
      { id: 'ticket', header: t('col.ticket'), cell: (c) => <span className="num text-muted">#{c.ticket}</span>, sort: (c) => c.ticket, mobile: 'detail' },
      { id: 'symbol', header: t('col.instrument'), cell: (c) => <SymbolCell symbol={c.symbol} />, sort: (c) => c.symbol, mobile: 'title' },
      { id: 'side', header: t('col.direction'), cell: (c) => <SideCell side={c.side} />, sort: (c) => c.side, mobile: 'title' },
      { id: 'lots', header: t('col.volume'), cell: (c) => <span className="num">{formatLots(c.lots)}</span>, sort: (c) => c.lots, align: 'end', mobile: 'detail' },
      { id: 'open', header: t('col.openPrice'), cell: (c) => <span className="num">{formatPrice(c.openPrice, SPECS[c.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'close', header: t('col.closePrice'), cell: (c) => <span className="num">{formatPrice(c.closePrice, SPECS[c.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'ot', header: t('col.openTime'), cell: (c) => <span className="num text-muted">{formatSimTime(c.openTime, false)}</span>, sort: (c) => c.openTime, mobile: 'detail' },
      { id: 'ct', header: t('col.closeTime'), cell: (c) => <span className="num text-muted">{formatSimTime(c.closeTime, false)}</span>, sort: (c) => c.closeTime, mobile: 'detail' },
      { id: 'reason', header: t('col.reason'), cell: (c) => <Badge tone={c.reason === 'TP' ? 'up' : c.reason === 'MANUAL' ? 'neutral' : 'down'}>{t(`reason.${c.reason}` as TKey)}</Badge>, sort: (c) => c.reason, mobile: 'detail' },
      { id: 'swap', header: t('col.swap'), cell: (c) => <span className="num text-muted">{formatMoney(c.swap, currency)}</span>, sort: (c) => c.swap, align: 'end', mobile: 'detail' },
      { id: 'comm', header: t('col.commission'), cell: (c) => <span className="num text-muted">{formatMoney(c.commission, currency)}</span>, sort: (c) => c.commission, align: 'end', mobile: 'detail' },
      { id: 'net', header: t('col.finalPnl'), cell: (c) => <Pnl value={c.net} currency={currency} className="font-semibold" />, sort: (c) => c.net, align: 'end', mobile: 'value' },
    ],
    [t, currency],
  );
  return (
    <DataTable
      rows={trades}
      columns={columns}
      rowKey={(c) => c.ticket}
      initialSort={{ id: 'ct', dir: 'desc' }}
      empty={<EmptyState icon={<History size={28} />} text={t('empty.history')} hint={t('empty.historyHint')} />}
    />
  );
}

export function TransactionsTable({ transactions }: { transactions: Transaction[] }) {
  const { t } = useI18n();
  const currency = useCurrency();
  const columns = useMemo<Column<Transaction>[]>(
    () => [
      { id: 'time', header: t('col.time'), cell: (x) => <span className="num text-muted">{formatSimTime(x.time)}</span>, sort: (x) => x.time, mobile: 'title' },
      { id: 'type', header: t('col.type'), cell: (x) => <Badge tone={x.type === 'TRADE' ? 'neutral' : x.amount >= 0 ? 'up' : 'down'}>{t(`tx.${x.type}` as TKey)}</Badge>, sort: (x) => x.type, mobile: 'title' },
      { id: 'ticket', header: t('col.ticket'), cell: (x) => <span className="num text-muted">{x.ticket ? `#${x.ticket}` : '—'}</span>, mobile: 'detail' },
      { id: 'amount', header: t('col.amount'), cell: (x) => <Pnl value={x.amount} currency={currency} className="font-semibold" />, sort: (x) => x.amount, align: 'end', mobile: 'value' },
      { id: 'balance', header: t('col.balanceAfter'), cell: (x) => <span className="num">{formatMoney(x.balanceAfter, currency)}</span>, sort: (x) => x.balanceAfter, align: 'end', mobile: 'detail' },
    ],
    [t, currency],
  );
  return (
    <DataTable
      rows={transactions}
      columns={columns}
      rowKey={(x) => x.id ?? `${x.time}-${x.type}-${x.amount}`}
      initialSort={{ id: 'time', dir: 'desc' }}
      empty={<EmptyState icon={<Wallet size={28} />} text={t('empty.transactions')} />}
    />
  );
}
