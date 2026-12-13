import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import type { RouteId } from '../../hooks/useRoute';
import { formatMoney, formatSimTime } from '../../utils/format';
import { Badge } from '../ui/Display';
import { Menu, WifiOff } from '../ui/icons';
import { LanguageToggle } from './LanguageToggle';
import { ProfileSelect } from './ProfileSelect';
import { SimControls } from './SimControls';
import { NAV_ITEMS } from './nav';

export function TopBar({ route, onMenu }: { route: RouteId; onMenu: () => void }) {
  const { t } = useI18n();
  const simTime = useApp((s) => s.simTime);
  const metrics = useApp((s) => s.metrics);
  const currency = useApp((s) => s.trading?.account.currency ?? 'USD');
  const online = useApp((s) => s.pwa.online);
  const title = NAV_ITEMS.find((n) => n.id === route)?.label ?? 'nav.terminal';

  return (
    <header className="safe-t flex h-12 shrink-0 items-center gap-2.5 border-b bg-panel px-3 md:px-4">
      <button onClick={onMenu} aria-label={t('nav.menu')} className="-ms-1 rounded-md p-1.5 text-muted hover:bg-raised hover:text-ink md:hidden">
        <Menu size={20} />
      </button>
      <h1 className="truncate text-[15px] font-semibold md:text-base">{t(title)}</h1>
      <span className="hidden sm:block">
        <Badge tone="warn">{t('common.simulated')}</Badge>
      </span>
      {!online ? (
        <Badge tone="neutral" className="gap-1">
          <WifiOff size={11} />
          <span className="hidden sm:inline">{t('pwa.offline')}</span>
        </Badge>
      ) : null}
      <div className="flex-1" />
      <div className="num hidden text-xs text-muted lg:block" title={t('sim.clock')}>
        {simTime > 0 ? `${formatSimTime(simTime)} UTC` : ''}
      </div>
      {metrics ? (
        <div className="hidden items-baseline gap-1.5 text-xs md:flex">
          <span className="text-muted">{t('account.equity')}</span>
          <span className="num font-semibold text-ink">{formatMoney(metrics.equity, currency)}</span>
        </div>
      ) : null}
      <SimControls compact />
      <div className="hidden w-32 lg:block">
        <ProfileSelect />
      </div>
      <div className="hidden md:block">
        <LanguageToggle />
      </div>
    </header>
  );
}
