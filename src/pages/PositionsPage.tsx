import { useMemo, useState } from 'react';
import { controller } from '../app/controller';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { ALL_SYMBOLS, SPECS } from '../engine/instruments';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Panel, Pnl, Stat } from '../components/ui/Display';
import { Select } from '../components/ui/Fields';
import { PositionsTable } from '../components/trading/PositionsTable';
import { ToolbarRow } from '../components/trading/shared';
import { PageContainer } from './layout';

export function PositionsPage() {
  const { t } = useI18n();
  const trading = useApp((s) => s.trading);
  const metrics = useApp((s) => s.metrics);
  const [symbol, setSymbol] = useState('');
  const [side, setSide] = useState('');
  const [confirm, setConfirm] = useState<'all' | 'profit' | 'loss' | null>(null);

  const rows = useMemo(
    () => (trading ? trading.positions.filter((p) => (!symbol || p.symbol === symbol) && (!side || p.side === side)) : []),
    [trading, symbol, side],
  );
  if (!trading) return null;
  const cur = trading.account.currency;
  const msg = confirm ? t(`positions.confirm.${confirm}` as 'positions.confirm.all') : '';

  return (
    <PageContainer className="space-y-3">
      <Panel bodyClassName="grid grid-cols-2 gap-4 p-3.5 sm:grid-cols-4">
        <Stat label={t('positions.open')} value={String(trading.positions.length)} />
        <Stat label={t('account.floatingPnl')} value={metrics ? <Pnl value={metrics.floatingPnl} currency={cur} /> : '—'} />
        <Stat label={t('account.usedMargin')} value={metrics ? metrics.usedMargin.toFixed(2) : '—'} />
        <Stat label={t('account.marginLevel')} value={metrics?.marginLevel != null ? `${metrics.marginLevel.toFixed(1)}%` : '—'} />
      </Panel>
      <Panel>
        <ToolbarRow>
          <Select aria-label={t('col.instrument')} className="h-8 w-36 text-xs" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
            <option value="">{t('filter.allInstruments')}</option>
            {ALL_SYMBOLS.map((s) => (
              <option key={s} value={s}>
                {SPECS[s]?.display}
              </option>
            ))}
          </Select>
          <Select aria-label={t('col.direction')} className="h-8 w-32 text-xs" value={side} onChange={(e) => setSide(e.target.value)}>
            <option value="">{t('filter.allSides')}</option>
            <option value="BUY">{t('side.BUY')}</option>
            <option value="SELL">{t('side.SELL')}</option>
          </Select>
          <div className="ms-auto flex flex-wrap gap-2">
            <Button size="sm" disabled={trading.positions.length === 0} onClick={() => setConfirm('profit')}>
              {t('positions.closeProfit')}
            </Button>
            <Button size="sm" disabled={trading.positions.length === 0} onClick={() => setConfirm('loss')}>
              {t('positions.closeLoss')}
            </Button>
            <Button size="sm" variant="danger" disabled={trading.positions.length === 0} onClick={() => setConfirm('all')}>
              {t('positions.closeAll')}
            </Button>
          </div>
        </ToolbarRow>
        <PositionsTable positions={rows} />
      </Panel>
      {confirm ? (
        <ConfirmDialog
          title={t('positions.closeTitle')}
          message={msg}
          confirmLabel={t('action.close')}
          danger
          onConfirm={() => controller.closeAll(confirm)}
          onClose={() => setConfirm(null)}
        />
      ) : null}
    </PageContainer>
  );
}
