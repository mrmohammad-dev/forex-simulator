import { useMemo } from 'react';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { navigate } from '../../hooks/useRoute';
import { SPECS } from '../../engine/instruments';
import { priceToPips } from '../../trading/pips';
import { formatPips } from '../../utils/format';
import { Button } from '../ui/Button';
import { DataTable, type Column } from '../ui/DataTable';
import { Change, EmptyState, PriceText } from '../ui/Display';
import { ArrowDown, ArrowUp, Eye, Star, Trash2 } from '../ui/icons';
import { regimeKey } from './InstrumentHeader';

interface Props {
  symbols: string[];
  editing: boolean;
  /** Dashboard variant: fewer columns, no actions. */
  compact?: boolean;
}

export function MarketWatchTable({ symbols, editing, compact = false }: Props) {
  const { t } = useI18n();
  const quotes = useApp((s) => s.quotes);
  const reference = useApp((s) => s.reference);
  const regimes = useApp((s) => s.regimes);
  const paused = useApp((s) => s.prefs.paused);
  const selected = useApp((s) => s.prefs.selectedSymbol);
  const watchlist = useApp((s) => s.watchlist);

  const open = (symbol: string) => {
    controller.selectSymbol(symbol);
    navigate('terminal');
  };
  const sortable = !editing;

  const columns = useMemo<Column<string>[]>(() => {
    const change = (s: string): number | null => {
      const q = quotes[s];
      const ref = reference[s];
      return q && ref ? q.bid - ref : null;
    };
    const pct = (s: string): number | null => {
      const c = change(s);
      const ref = reference[s];
      return c !== null && ref ? (c / ref) * 100 : null;
    };
    const cols: Column<string>[] = [
      {
        id: 'symbol',
        header: t('col.instrument'),
        cell: (s) => (
          <span className="inline-flex items-center gap-1.5">
            {selected === s ? <Star size={12} className="fill-warn text-warn" /> : null}
            <span className="num font-semibold">{SPECS[s]?.display}</span>
          </span>
        ),
        sort: sortable ? (s) => s : undefined,
        mobile: 'title',
      },
      {
        id: 'bid',
        header: 'Bid',
        cell: (s) => {
          const q = quotes[s];
          const spec = SPECS[s];
          return q && spec ? <PriceText price={q.bid} digits={spec.digits} flash tone="text-sell" /> : <span>—</span>;
        },
        sort: sortable ? (s) => quotes[s]?.bid ?? 0 : undefined,
        align: 'end',
        mobile: 'detail',
      },
      {
        id: 'ask',
        header: 'Ask',
        cell: (s) => {
          const q = quotes[s];
          const spec = SPECS[s];
          return q && spec ? <PriceText price={q.ask} digits={spec.digits} flash tone="text-buy" /> : <span>—</span>;
        },
        sort: sortable ? (s) => quotes[s]?.ask ?? 0 : undefined,
        align: 'end',
        mobile: 'detail',
      },
      {
        id: 'spread',
        header: t('market.spread'),
        cell: (s) => {
          const q = quotes[s];
          const spec = SPECS[s];
          return <span className="num text-muted">{q && spec ? formatPips(priceToPips(spec, q.ask - q.bid)) : '—'}</span>;
        },
        sort: sortable ? (s) => (quotes[s] ? quotes[s]!.ask - quotes[s]!.bid : 0) / (SPECS[s]?.pipSize ?? 1) : undefined,
        align: 'end',
        mobile: 'detail',
      },
      {
        id: 'chg',
        header: t('market.change'),
        cell: (s) => {
          const c = change(s);
          const spec = SPECS[s];
          return <Change value={c !== null && spec ? priceToPips(spec, c) : null} digits={1} suffix="" />;
        },
        sort: sortable ? (s) => change(s) ?? 0 : undefined,
        align: 'end',
        mobile: 'detail',
      },
      {
        id: 'pct',
        header: t('market.changePct'),
        cell: (s) => <Change value={pct(s)} />,
        sort: sortable ? (s) => pct(s) ?? 0 : undefined,
        align: 'end',
        mobile: 'value',
      },
    ];
    if (compact) return cols.filter((c) => ['symbol', 'bid', 'ask', 'pct'].includes(c.id));
    cols.push({
      id: 'status',
      header: t('market.status'),
      cell: (s) => {
        const label = paused ? t('sim.paused') : t(regimeKey(regimes[s]));
        return (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <span className={`h-1.5 w-1.5 rounded-full ${paused ? 'bg-warn' : 'bg-up'}`} />
            {label}
          </span>
        );
      },
      mobile: 'detail',
    });
    return cols;
  }, [t, quotes, reference, regimes, paused, selected, sortable, compact]);

  const move = (s: string, dir: -1 | 1) => controller.moveInWatchlist(s, dir);
  const idx = (s: string) => watchlist.indexOf(s);

  return (
    <DataTable
      key={editing ? 'edit' : 'view'}
      rows={symbols}
      columns={columns}
      rowKey={(s) => s}
      onRowClick={editing || compact ? (compact ? open : undefined) : open}
      empty={<EmptyState icon={<Eye size={28} />} text={t('empty.watchlist')} hint={t('empty.watchlistHint')} />}
      actionsHeader={compact ? undefined : t('col.actions')}
      actions={
        compact
          ? undefined
          : (s) =>
              editing ? (
                <>
                  <Button size="sm" aria-label={t('action.moveUp')} disabled={idx(s) <= 0} onClick={() => move(s, -1)}>
                    <ArrowUp size={13} />
                  </Button>
                  <Button size="sm" aria-label={t('action.moveDown')} disabled={idx(s) >= watchlist.length - 1} onClick={() => move(s, 1)}>
                    <ArrowDown size={13} />
                  </Button>
                  <Button size="sm" variant="danger" aria-label={t('action.remove')} onClick={() => controller.removeFromWatchlist(s)}>
                    <Trash2 size={13} />
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={(e) => {
                    e.stopPropagation();
                    open(s);
                  }}
                >
                  {t('action.trade')}
                </Button>
              )
      }
    />
  );
}
