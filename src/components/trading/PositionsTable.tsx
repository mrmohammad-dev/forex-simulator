import { useMemo, useState } from 'react';
import type { Position } from '../../types';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { exitPrice } from '../../trading/execution';
import { valuePosition } from '../../trading/margin';
import { formatLots, formatMoney, formatPrice, formatSimTime } from '../../utils/format';
import { Button } from '../ui/Button';
import { DataTable, type Column } from '../ui/DataTable';
import { EmptyState, Pnl } from '../ui/Display';
import { Layers } from '../ui/icons';
import { ModifyDialog, type ModifyTarget } from './ModifyDialog';
import { SideCell, SymbolCell, useCurrency } from './shared';

export function PositionsTable({ positions, compact = false }: { positions: Position[]; compact?: boolean }) {
  const { t } = useI18n();
  const quotes = useApp((s) => s.quotes);
  const account = useApp((s) => s.trading?.account);
  const currency = useCurrency();
  const [modify, setModify] = useState<ModifyTarget | null>(null);

  const pnl = (p: Position): number | null => {
    if (!account) return null;
    const v = valuePosition(p, account, quotes);
    return v.ok ? v.value.net : null;
  };

  const columns = useMemo<Column<Position>[]>(
    () => {
      const all: Column<Position>[] = [
      { id: 'ticket', header: t('col.ticket'), cell: (p) => <span className="num text-muted">#{p.ticket}</span>, sort: (p) => p.ticket, mobile: 'detail' },
      { id: 'symbol', header: t('col.instrument'), cell: (p) => <SymbolCell symbol={p.symbol} />, sort: (p) => p.symbol, mobile: 'title' },
      { id: 'side', header: t('col.direction'), cell: (p) => <SideCell side={p.side} />, sort: (p) => p.side, mobile: 'title' },
      { id: 'lots', header: t('col.volume'), cell: (p) => <span className="num">{formatLots(p.lots)}</span>, sort: (p) => p.lots, align: 'end', mobile: 'detail' },
      { id: 'open', header: t('col.openPrice'), cell: (p) => <span className="num">{formatPrice(p.openPrice, SPECS[p.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      {
        id: 'cur',
        header: t('col.currentPrice'),
        cell: (p) => {
          const q = quotes[p.symbol];
          return <span className="num">{q ? formatPrice(exitPrice(p.side, q), SPECS[p.symbol]?.digits ?? 5) : '—'}</span>;
        },
        align: 'end',
        mobile: 'detail',
      },
      { id: 'sl', header: t('col.sl'), cell: (p) => <span className="num text-muted">{formatPrice(p.sl, SPECS[p.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'tp', header: t('col.tp'), cell: (p) => <span className="num text-muted">{formatPrice(p.tp, SPECS[p.symbol]?.digits ?? 5)}</span>, align: 'end', mobile: 'detail' },
      { id: 'swap', header: t('col.swap'), cell: (p) => <span className="num text-muted">{formatMoney(p.swap, currency)}</span>, sort: (p) => p.swap, align: 'end', mobile: 'detail' },
      { id: 'comm', header: t('col.commission'), cell: (p) => <span className="num text-muted">{formatMoney(p.commission, currency)}</span>, sort: (p) => p.commission, align: 'end', mobile: 'detail' },
      { id: 'time', header: t('col.openTime'), cell: (p) => <span className="num text-muted">{formatSimTime(p.openTime, false)}</span>, sort: (p) => p.openTime, mobile: 'detail', className: 'hidden 2xl:table-cell' },
      {
        id: 'pnl',
        header: t('col.floatingPnl'),
        cell: (p) => {
          const v = pnl(p);
          return v === null ? <span className="num text-muted">—</span> : <Pnl value={v} currency={currency} className="font-semibold" />;
        },
        sort: (p) => pnl(p) ?? 0,
        align: 'end',
        mobile: 'value',
      },
      ];
      return compact ? all.filter((c) => ['symbol', 'side', 'lots', 'open', 'cur', 'pnl'].includes(c.id)) : all;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, quotes, currency, account, compact],
  );

  return (
    <>
      <DataTable
        rows={positions}
        columns={columns}
        rowKey={(p) => p.ticket}
        initialSort={{ id: 'ticket', dir: 'desc' }}
        empty={<EmptyState icon={<Layers size={28} />} text={t('empty.positions')} hint={t('empty.positionsHint')} />}
        actionsHeader={compact ? undefined : t('col.actions')}
        actions={compact ? undefined : (p) => (
          <>
            <Button size="sm" onClick={() => setModify({ kind: 'position', ticket: p.ticket })}>
              {t('action.modify')}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                const r = controller.closePosition(p.ticket);
                if (!r.ok) controller.reportError(r.error);
              }}
            >
              {t('action.close')}
            </Button>
          </>
        )}
      />
      {modify ? <ModifyDialog target={modify} onClose={() => setModify(null)} /> : null}
    </>
  );
}
