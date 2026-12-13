import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { navigate, type RouteId } from '../../hooks/useRoute';
import { NAV_ITEMS } from './nav';
import { Menu } from '../ui/icons';

const MAIN: RouteId[] = ['market', 'terminal', 'positions', 'history'];

export function MobileNav({ route, onMore }: { route: RouteId; onMore: () => void }) {
  const { t } = useI18n();
  const positions = useApp((s) => s.trading?.positions.length ?? 0);
  const items = NAV_ITEMS.filter((n) => MAIN.includes(n.id)).sort((a, b) => MAIN.indexOf(a.id) - MAIN.indexOf(b.id));
  const btn = 'relative flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors';
  return (
    <nav className="safe-b flex shrink-0 border-t bg-panel md:hidden" aria-label={t('nav.menu')}>
      {items.map((item) => {
        const active = item.id === route;
        const Icon = item.icon;
        return (
          <button key={item.id} onClick={() => navigate(item.id)} aria-current={active ? 'page' : undefined} className={`${btn} ${active ? 'text-accent' : 'text-muted'}`}>
            <Icon size={20} />
            <span>{t(item.label)}</span>
            {item.id === 'positions' && positions > 0 ? (
              <span className="num absolute end-[calc(50%-1.4rem)] top-1 rounded-full bg-accent px-1.5 text-[9px] font-bold text-white">{positions}</span>
            ) : null}
          </button>
        );
      })}
      <button onClick={onMore} className={`${btn} text-muted`}>
        <Menu size={20} />
        <span>{t('nav.more')}</span>
      </button>
    </nav>
  );
}
