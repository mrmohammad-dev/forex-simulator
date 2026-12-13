import { useMemo, useState } from 'react';
import type { PendingOrder } from '../../types';
import { controller } from '../../app/controller';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { formatLots, formatPrice, formatSimTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { DataTable, type Column } from '../ui/DataTable';
import { Badge, EmptyState } from '../ui/Display';
import { Clock } from '../ui/icons';
import { ModifyDialog, type ModifyTarget } from './ModifyDialog';
import { SymbolCell } from './shared';
import type { TKey } from '../../i18n/translate';

const STATUS_TONE = { PENDING: 'accent', FILLED: 'up', CANCELLED: 'neutral', REJECTED: 'down' } as const;

export function OrdersTable({ orders }: { orders: PendingOrder[] }) {
  const { t } = useI18n();
  const [modify, setModify] = useState<ModifyTarget | null>(null);

  const columns = useMemo<Column<PendingOrder>[]>(
    () => [
      { id: 'ticket', header: t('col.ticket'), cell: (o) => <span className="num text-muted">#{o.ticket}</span>, sort: (o) => o.ticket, mobile: 'detail' },
      { id: 'symbol', header: t('col.instrument'), cell: (o) => <SymbolCell symbol={o.symbol} />, sort: (o) => o.symbol, mobile: 'title' },
      {
        id: 'kind',
        header: t('col.orderType'),
        cell: (o) => <Badge tone={o.kind.startsWith('BUY') ? 'accent' : 'down'}>{t(`order.kind.${o.kind}` as TKey)}</Badge>,
        sort: (o) => o.kind,
        mobile: 'title',
      },
      { id: 'lots', header: t('col.volume'), cell: (o) => <span className="num">{formatLots(o.lots)}</span>, sort: (o) => o.lots, align: 'end', mobile: 'detail' },
      { id: 'price', header: t('col.entryPrice'), cell: (o) => <span className="num font-medium">{formatPrice(o.price, SPECS[o.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'value' },
      { id: 'sl', header: t('col.sl'), cell: (o) => <span className="num text-muted">{formatPrice(o.sl, SPECS[o.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'tp', header: t('col.tp'), cell: (o) => <span className="num text-muted">{formatPrice(o.tp, SPECS[o.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'created', header: t('col.created'), cell: (o) => <span className="num text-muted">{formatSimTime(o.createdTime, false)}</span>, sort: (o) => o.createdTime, mobile: 'detail' },
      {
        id: 'status',
        header: t('col.status'),
        cell: (o) => (
          <span className="inline-flex items-center gap-1.5">
            <Badge tone={STATUS_TONE[o.status]}>{t(`status.${o.status}` as TKey)}</Badge>
            {o.note ? <span className="text-[11px] text-faint">{t(`err.${o.note}` as TKey)}</span> : null}
          </span>
        ),
        sort: (o) => o.status,
        mobile: 'detail',
      },
    ],
    [t],
  );

  return (
    <>
      <DataTable
        rows={orders}
        columns={columns}
        rowKey={(o) => o.ticket}
        initialSort={{ id: 'ticket', dir: 'desc' }}
        empty={<EmptyState icon={<Clock size={28} />} text={t('empty.orders')} hint={t('empty.ordersHint')} />}
        actionsHeader={t('col.actions')}
        actions={(o) =>
          o.status === 'PENDING' ? (
            <>
              <Button size="sm" onClick={() => setModify({ kind: 'order', ticket: o.ticket })}>
                {t('action.modify')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  const r = controller.cancelOrder(o.ticket);
                  if (!r.ok) controller.reportError(r.error);
                }}
              >
                {t('action.cancel')}
              </Button>
            </>
          ) : null
        }
      />
      {modify ? <ModifyDialog target={modify} onClose={() => setModify(null)} /> : null}
    </>
  );
}
