import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { navigate, type RouteId } from '../../hooks/useRoute';
import { NAV_ITEMS } from './nav';

interface Props {
  route: RouteId;
  /** Expanded (labels visible) variant used by the phone drawer. */
  expanded?: boolean;
  onNavigate?: () => void;
}

export function Sidebar({ route, expanded = false, onNavigate }: Props) {
  const { t } = useI18n();
  const positions = useApp((s) => s.trading?.positions.length ?? 0);
  const pending = useApp((s) => s.trading?.orders.filter((o) => o.status === 'PENDING').length ?? 0);
  const label = expanded ? '' : 'hidden xl:inline';
  return (
    <nav className="flex h-full flex-col gap-1 p-2" aria-label={t('nav.menu')}>
      <div className={`mb-3 flex items-center gap-2.5 px-2 pt-1 ${expanded ? '' : 'justify-center xl:justify-start'}`}>
        <img src="icons/icon-192.png" alt="" width={30} height={30} className="rounded-lg" />
        <div className={`leading-tight ${label}`}>
          <div className="text-[15px] font-bold tracking-tight">FX Sim</div>
          <div className="text-[10px] font-medium text-warn">{t('common.simulated')}</div>
        </div>
      </div>
      {NAV_ITEMS.map((item) => {
        const active = item.id === route;
        const count = item.id === 'positions' ? positions : item.id === 'orders' ? pending : 0;
        const Icon = item.icon;
        return (
          <a
            key={item.id}
            href={`#/${item.id}`}
            onClick={(e) => {
              e.preventDefault();
              navigate(item.id);
              onNavigate?.();
            }}
            title={t(item.label)}
            aria-current={active ? 'page' : undefined}
            className={`group relative flex h-10 items-center gap-3 rounded-md px-3 text-[13px] font-medium transition-colors ${
              expanded ? '' : 'justify-center xl:justify-start'
            } ${active ? 'bg-accent/12 text-ink' : 'text-muted hover:bg-raised hover:text-ink'}`}
          >
            {active ? <span className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-accent" /> : null}
            <Icon size={18} className={active ? 'text-accent' : ''} />
            <span className={`flex-1 truncate ${label}`}>{t(item.label)}</span>
            {count > 0 ? (
              <span className={`num rounded-full bg-accent/20 px-1.5 text-[11px] font-semibold text-accent ${expanded ? '' : 'absolute end-1 top-1 xl:static'}`}>{count}</span>
            ) : null}
          </a>
        );
      })}
      <div className={`mt-auto px-2 pb-1 text-[10px] leading-snug text-faint ${label}`}>{t('common.disclaimerShort')}</div>
    </nav>
  );
}
