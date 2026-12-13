import { useEffect, type ComponentType } from 'react';
import { controller } from './app/controller';
import { useApp } from './store/appStore';
import { useI18n } from './i18n';
import { useRoute, type RouteId } from './hooks/useRoute';
import { AppShell } from './components/layout/AppShell';
import { Button } from './components/ui/Button';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { DashboardPage } from './pages/DashboardPage';
import { HistoryPage } from './pages/HistoryPage';
import { MarketWatchPage } from './pages/MarketWatchPage';
import { OrdersPage } from './pages/OrdersPage';
import { PositionsPage } from './pages/PositionsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatisticsPage } from './pages/StatisticsPage';
import { TerminalPage } from './pages/TerminalPage';
import type { TKey } from './i18n/translate';

const PAGES: Record<RouteId, ComponentType> = {
  dashboard: DashboardPage,
  market: MarketWatchPage,
  terminal: TerminalPage,
  positions: PositionsPage,
  orders: OrdersPage,
  history: HistoryPage,
  statistics: StatisticsPage,
  settings: SettingsPage,
};

function Splash({ step, progress }: { step: TKey; progress: number }) {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-canvas">
      <img src="icons/icon-192.png" alt="" width={72} height={72} className="rounded-2xl" />
      <div className="text-lg font-bold tracking-tight">FX Sim Terminal</div>
      <div className="h-1 w-40 overflow-hidden rounded-full bg-raised">
        <div
          className="h-full animate-pulse rounded-full bg-accent transition-all duration-150"
          style={{ width: String(Math.round(progress * 100)) + '%' }}
        />
      </div>
      <div className="text-xs text-muted">
        {t(step)}{progress > 0 ? ' · ' + Math.round(progress * 100) + '%' : ''}
      </div>
    </div>
  );
}

function FatalError({ message }: { message: string }) {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-canvas p-6 text-center">
      <h1 className="text-lg font-bold">{t('fatal.title')}</h1>
      <p className="max-w-md text-sm text-muted">{t('fatal.body')}</p>
      <pre className="max-w-full overflow-auto rounded-md border border-line bg-panel p-3 text-start text-xs text-down">{message}</pre>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => controller.retryStorage()}>
          {t('common.retry')}
        </Button>
        <Button variant="danger" onClick={() => void controller.resetAllData()}>
          {t('settings.resetAll')}
        </Button>
      </div>
    </div>
  );
}

export default function App() {
  const status = useApp((s) => s.status);
  const step = useApp((s) => s.bootStep);
  const progress = useApp((s) => s.bootProgress);
  const fatal = useApp((s) => s.fatalError);
  const route = useRoute();

  useEffect(() => {
    void controller.boot();
  }, []);

  if (status === 'error') return <FatalError message={fatal ?? 'Unknown error'} />;
  if (status === 'booting') return <Splash step={step as TKey} progress={progress} />;

  const Page = PAGES[route];
  return (
    <AppShell route={route}>
      <ErrorBoundary key={route}>
        <Page />
      </ErrorBoundary>
    </AppShell>
  );
}
