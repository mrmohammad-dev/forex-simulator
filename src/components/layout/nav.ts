import type { LucideIcon } from 'lucide-react';
import type { RouteId } from '../../hooks/useRoute';
import type { TKey } from '../../i18n/translate';
import { BarChart3, CandlestickChart, Clock, Eye, History, Layers, LayoutDashboard, Settings } from '../ui/icons';

export interface NavItem {
  id: RouteId;
  label: TKey;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'nav.dashboard', icon: LayoutDashboard },
  { id: 'market', label: 'nav.market', icon: Eye },
  { id: 'terminal', label: 'nav.terminal', icon: CandlestickChart },
  { id: 'positions', label: 'nav.positions', icon: Layers },
  { id: 'orders', label: 'nav.orders', icon: Clock },
  { id: 'history', label: 'nav.history', icon: History },
  { id: 'statistics', label: 'nav.statistics', icon: BarChart3 },
  { id: 'settings', label: 'nav.settings', icon: Settings },
];
