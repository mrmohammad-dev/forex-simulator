import { useMemo, useState } from 'react';
import { controller } from '../app/controller';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { ALL_SYMBOLS, SPECS, searchSymbols } from '../engine/instruments';
import { MarketWatchTable } from '../components/market/MarketWatchTable';
import { Button } from '../components/ui/Button';
import { TextInput } from '../components/ui/Fields';
import { Panel } from '../components/ui/Display';
import { Pencil, Plus, Search } from '../components/ui/icons';
import { PageContainer } from './layout';

export function MarketWatchPage() {
  const { t } = useI18n();
  const watchlist = useApp((s) => s.watchlist);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState(false);

  const shown = useMemo(() => searchSymbols(query, watchlist), [query, watchlist]);
  const addable = useMemo(
    () => (query.trim() ? searchSymbols(query).filter((s) => !watchlist.includes(s)) : ALL_SYMBOLS.filter((s) => !watchlist.includes(s))),
    [query, watchlist],
  );

  return (
    <PageContainer className="space-y-3">
      <Panel bodyClassName="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search size={15} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-faint" />
            <TextInput className="ps-9" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('market.search')} aria-label={t('market.search')} />
          </div>
          <Button variant={editing ? 'primary' : 'subtle'} onClick={() => setEditing((v) => !v)}>
            <Pencil size={14} />
            {editing ? t('common.done') : t('market.organize')}
          </Button>
        </div>
        {addable.length > 0 && (editing || query.trim()) ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="me-1 text-xs text-muted">{t('market.addInstrument')}:</span>
            {addable.map((s) => (
              <button
                key={s}
                onClick={() => controller.addToWatchlist(s)}
                className="num inline-flex h-7 items-center gap-1 rounded-full border border-line bg-raised px-2.5 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent"
              >
                <Plus size={12} />
                {SPECS[s]?.display}
              </button>
            ))}
          </div>
        ) : null}
      </Panel>
      <Panel>
        <MarketWatchTable symbols={shown} editing={editing} />
      </Panel>
    </PageContainer>
  );
}
