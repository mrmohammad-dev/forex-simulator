import { useState } from 'react';
import type { Side } from '../types';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { useIsDesktop } from '../hooks/useMediaQuery';
import { SPECS } from '../engine/instruments';
import { priceToPips } from '../trading/pips';
import { formatPips } from '../utils/format';
import { PriceChart } from '../components/chart/PriceChart';
import { ChartToolbar } from '../components/chart/ChartToolbar';
import { InstrumentHeader } from '../components/market/InstrumentHeader';
import { BottomPanel } from '../components/trading/BottomPanel';
import { MarketInfo } from '../components/trading/MarketInfo';
import { OrderTicket } from '../components/trading/OrderTicket';
import { Panel, PriceText } from '../components/ui/Display';
import { ErrorBoundary } from '../components/ui/ErrorBoundary';
import { Modal } from '../components/ui/Modal';
import { Button } from '../components/ui/Button';

function ChartArea({ symbol }: { symbol: string }) {
  const { t } = useI18n();
  const timeframe = useApp((s) => s.prefs.timeframe);
  return (
    <>
      <ChartToolbar timeframe={timeframe} />
      <div className="min-h-0 flex-1">
        <ErrorBoundary
          fallback={(e, reset) => (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted">
              <p>{t('chart.failed')}</p>
              <p className="max-w-md text-xs text-faint">{e.message}</p>
              <Button size="sm" onClick={reset}>
                {t('common.retry')}
              </Button>
            </div>
          )}
        >
          <PriceChart symbol={symbol} timeframe={timeframe} />
        </ErrorBoundary>
      </div>
    </>
  );
}

function DesktopTerminal({ symbol }: { symbol: string }) {
  const { t } = useI18n();
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-h-0 min-w-0 flex-col border-e">
        <InstrumentHeader symbol={symbol} />
        <ChartArea symbol={symbol} />
        <div className="h-64 shrink-0 border-t">
          <BottomPanel />
        </div>
      </div>
      <aside className="min-h-0 space-y-3 overflow-y-auto bg-canvas p-3">
        <Panel title={t('ticket.newOrder')} bodyClassName="p-3.5">
          <OrderTicket symbol={symbol} />
        </Panel>
        <Panel title={t('market.info')}>
          <MarketInfo symbol={symbol} />
        </Panel>
      </aside>
    </div>
  );
}

function CompactTerminal({ symbol }: { symbol: string }) {
  const { t } = useI18n();
  const spec = SPECS[symbol];
  const quote = useApp((s) => s.quotes[symbol]);
  const [sheet, setSheet] = useState<Side | null>(null);
  return (
    <div className="flex min-h-full flex-col">
      <InstrumentHeader symbol={symbol} />
      <div className="flex h-[24rem] shrink-0 flex-col sm:h-[30rem]">
        <ChartArea symbol={symbol} />
      </div>
      <div className="min-h-[18rem] flex-1 border-t">
        <BottomPanel />
      </div>
      {spec && quote ? (
        <div className="sticky bottom-0 z-20 border-t bg-panel/95 p-2 backdrop-blur">
          <div className="mx-auto flex max-w-xl items-stretch gap-2">
            <button onClick={() => setSheet('SELL')} className="flex h-14 flex-1 flex-col items-center justify-center rounded-lg bg-sell text-white active:scale-[0.98]">
              <span className="text-[11px] font-bold">{t('side.SELL')}</span>
              <PriceText price={quote.bid} digits={spec.digits} size="md" tone="text-white" />
            </button>
            <div className="flex w-14 shrink-0 flex-col items-center justify-center text-[10px] text-muted">
              <span className="num text-xs font-semibold text-ink">{formatPips(priceToPips(spec, quote.ask - quote.bid))}</span>
              {t('ticket.pips')}
            </div>
            <button onClick={() => setSheet('BUY')} className="flex h-14 flex-1 flex-col items-center justify-center rounded-lg bg-buy text-white active:scale-[0.98]">
              <span className="text-[11px] font-bold">{t('side.BUY')}</span>
              <PriceText price={quote.ask} digits={spec.digits} size="md" tone="text-white" />
            </button>
          </div>
        </div>
      ) : null}
      {sheet ? (
        <Modal title={`${t('ticket.newOrder')} · ${spec?.display ?? symbol}`} onClose={() => setSheet(null)}>
          <OrderTicket symbol={symbol} side={sheet} onDone={() => setSheet(null)} />
        </Modal>
      ) : null}
    </div>
  );
}

export function TerminalPage() {
  const desktop = useIsDesktop();
  const symbol = useApp((s) => s.prefs.selectedSymbol);
  return desktop ? <DesktopTerminal symbol={symbol} /> : <CompactTerminal symbol={symbol} />;
}
