import type { ReactNode } from 'react';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { SideBadge } from '../ui/Display';
import type { Side } from '../../types';

export function SymbolCell({ symbol }: { symbol: string }) {
  return <span className="num font-semibold">{SPECS[symbol]?.display ?? symbol}</span>;
}

export function SideCell({ side }: { side: Side }) {
  const { t } = useI18n();
  return <SideBadge side={side} label={t(side === 'BUY' ? 'side.BUY' : 'side.SELL')} />;
}

/** Account currency of the active profile. */
export function useCurrency() {
  return useApp((s) => s.trading?.account.currency ?? 'USD');
}

export function ToolbarRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">{children}</div>;
}
