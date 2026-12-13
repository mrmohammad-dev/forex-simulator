import { useState, type ReactNode } from 'react';
import type { RouteId } from '../../hooks/useRoute';
import { useI18n } from '../../i18n';
import { Toasts } from '../ui/Toasts';
import { X } from '../ui/icons';
import { Banners } from './Banners';
import { LanguageToggle } from './LanguageToggle';
import { MobileNav } from './MobileNav';
import { ProfileSelect } from './ProfileSelect';
import { SimControls } from './SimControls';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

export function AppShell({ route, children }: { route: RouteId; children: ReactNode }) {
  const { t } = useI18n();
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="flex h-full bg-canvas text-ink">
      <aside className="hidden w-16 shrink-0 border-e bg-panel md:block xl:w-56">
        <Sidebar route={route} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar route={route} onMenu={() => setDrawer(true)} />
        <Banners />
        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
        <MobileNav route={route} onMore={() => setDrawer(true)} />
      </div>

      {drawer ? (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label={t('nav.menu')}>
          <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
          <div className="fx-fade-up safe-t absolute inset-y-0 start-0 flex w-72 max-w-[85%] flex-col border-e bg-panel shadow-2xl">
            <button onClick={() => setDrawer(false)} aria-label={t('common.close')} className="absolute end-2 top-2 rounded-md p-1.5 text-muted hover:bg-raised">
              <X size={18} />
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Sidebar route={route} expanded onNavigate={() => setDrawer(false)} />
            </div>
            <div className="safe-b space-y-3 border-t p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">{t('settings.language')}</span>
                <LanguageToggle />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted">{t('sim.speed')}</span>
                <SimControls />
              </div>
              <ProfileSelect className="w-full" />
            </div>
          </div>
        </div>
      ) : null}
      <Toasts />
    </div>
  );
}
