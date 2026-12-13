import { useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n';
import { useIsMobile } from '../../hooks/useMediaQuery';
import { Button } from './Button';
import { Select } from './Fields';
import { ArrowDown, ArrowUp, ArrowUpDown } from './icons';

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Provide to make the column sortable. */
  sort?: (row: T) => number | string;
  align?: 'start' | 'end' | 'center';
  /** Role of the column in the phone card layout. */
  mobile?: 'title' | 'value' | 'detail' | 'hide';
  className?: string;
}

interface Props<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string | number;
  empty: ReactNode;
  actions?: (row: T) => ReactNode;
  actionsHeader?: string;
  initialSort?: { id: string; dir: 'asc' | 'desc' };
  onRowClick?: (row: T) => void;
  pageSize?: number;
}

const ALIGN = { start: 'text-start', end: 'text-end', center: 'text-center' } as const;

function compare(a: number | string, b: number | string): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b));
}

/**
 * Sortable table on desktop/tablet, card list on phones (the same column definitions drive both).
 */
export function DataTable<T>({ rows, columns, rowKey, empty, actions, actionsHeader, initialSort, onRowClick, pageSize = 200 }: Props<T>) {
  const { t } = useI18n();
  const mobile = useIsMobile();
  const [sort, setSort] = useState(initialSort ?? null);
  const [limit, setLimit] = useState(pageSize);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.id === sort.id);
    if (!col || !col.sort) return rows;
    const get = col.sort;
    const mul = sort.dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => mul * compare(get(a), get(b)));
  }, [rows, columns, sort]);

  if (rows.length === 0) return <>{empty}</>;
  const visible = sorted.slice(0, limit);
  const more = sorted.length > visible.length ? (
    <div className="flex justify-center p-3">
      <Button size="sm" onClick={() => setLimit((l) => l + pageSize)}>
        {t('table.showMore', { n: sorted.length - visible.length })}
      </Button>
    </div>
  ) : null;

  const toggle = (id: string) =>
    setSort((s) => (s && s.id === id ? (s.dir === 'asc' ? { id, dir: 'desc' } : null) : { id, dir: 'asc' }));

  if (mobile) {
    const sortable = columns.filter((c) => c.sort);
    const titles = columns.filter((c) => c.mobile === 'title');
    const value = columns.find((c) => c.mobile === 'value');
    const details = columns.filter((c) => (c.mobile ?? 'detail') === 'detail');
    return (
      <div>
        {sortable.length > 0 ? (
          <div className="flex items-center gap-2 px-3 pt-3">
            <Select
              aria-label={t('table.sortBy')}
              className="h-8 text-xs"
              value={sort?.id ?? ''}
              onChange={(e) => setSort(e.target.value ? { id: e.target.value, dir: sort?.dir ?? 'desc' } : null)}
            >
              <option value="">{t('table.sortBy')}</option>
              {sortable.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.header}
                </option>
              ))}
            </Select>
            <Button size="sm" aria-label={t('table.direction')} onClick={() => setSort((s) => (s ? { ...s, dir: s.dir === 'asc' ? 'desc' : 'asc' } : null))} disabled={!sort}>
              {sort?.dir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
            </Button>
          </div>
        ) : null}
        <ul className="space-y-2 p-3">
          {visible.map((row) => (
            <li
              key={rowKey(row)}
              className="rounded-lg border border-line bg-raised/40 p-3"
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  {titles.map((c) => (
                    <span key={c.id}>{c.cell(row)}</span>
                  ))}
                </div>
                {value ? <div className="shrink-0 text-end text-[15px] font-semibold">{value.cell(row)}</div> : null}
              </div>
              <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {details.map((c) => (
                  <div key={c.id} className="flex min-w-0 items-baseline justify-between gap-2">
                    <dt className="shrink-0 text-muted">{c.header}</dt>
                    <dd className="num min-w-0 truncate text-end text-ink">{c.cell(row)}</dd>
                  </div>
                ))}
              </dl>
              {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions(row)}</div> : null}
            </li>
          ))}
        </ul>
        {more}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-max border-collapse text-[13px]">
        <thead className="sticky top-0 z-10 bg-panel">
          <tr className="border-b text-[11px] font-semibold text-muted">
            {columns.map((c) => {
              const active = sort?.id === c.id;
              return (
                <th key={c.id} className={`whitespace-nowrap px-3 py-2 ${ALIGN[c.align ?? 'start']} ${c.className ?? ''}`}>
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() => toggle(c.id)}
                      className={`inline-flex items-center gap-1 hover:text-ink ${active ? 'text-ink' : ''}`}
                      aria-sort={active ? (sort?.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      {c.header}
                      {active ? sort?.dir === 'asc' ? <ArrowUp size={11} /> : <ArrowDown size={11} /> : <ArrowUpDown size={11} className="opacity-40" />}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
            {actions ? <th className="px-3 py-2 text-end">{actionsHeader ?? ''}</th> : null}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr
              key={rowKey(row)}
              className={`border-b border-line/60 transition-colors hover:bg-raised/50 ${onRowClick ? 'cursor-pointer' : ''}`}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <td key={c.id} className={`whitespace-nowrap px-3 py-1.5 ${ALIGN[c.align ?? 'start']} ${c.align === 'end' ? 'num' : ''} ${c.className ?? ''}`}>
                  {c.cell(row)}
                </td>
              ))}
              {actions ? (
                <td className="whitespace-nowrap px-3 py-1.5 text-end">
                  <div className="flex justify-end gap-1.5">{actions(row)}</div>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {more}
    </div>
  );
}
