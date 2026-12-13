import type { Account, AccountMetrics, IndicatorSettings, Preferences, QuoteBook } from '../types';
import type { TradingState } from '../trading/engine';
import { DEFAULT_PREFERENCES, DEFAULT_WATCHLIST } from '../db/defaults';
import { DEFAULT_INDICATORS } from '../indicators';
import { createStore, useStore } from './createStore';

export interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

export interface AppState {
  status: 'booting' | 'ready' | 'error';
  bootStep: string;
  bootProgress: number;
  fatalError: string | null;
  storageOk: boolean; // false => IndexedDB unavailable, running in memory only
  persistError: string | null; // last failed save
  prefs: Preferences;
  indicators: IndicatorSettings;
  watchlist: string[];
  accounts: Account[];
  trading: TradingState | null; // state of the active profile
  quotes: QuoteBook;
  reference: Record<string, number>; // bid ~24 simulated hours ago
  regimes: Record<string, number>;
  simTime: number; // simulated ms (UTC)
  metrics: AccountMetrics | null;
  metricsError: boolean;
  tick: number;
  toasts: Toast[];
  pwa: { offlineReady: boolean; updateAvailable: boolean; online: boolean };
}

export const appStore = createStore<AppState>({
  status: 'booting',
  bootStep: 'boot.storage',
  bootProgress: 0,
  fatalError: null,
  storageOk: true,
  persistError: null,
  prefs: DEFAULT_PREFERENCES,
  indicators: DEFAULT_INDICATORS,
  watchlist: [...DEFAULT_WATCHLIST],
  accounts: [],
  trading: null,
  quotes: {},
  reference: {},
  regimes: {},
  simTime: 0,
  metrics: null,
  metricsError: false,
  tick: 0,
  toasts: [],
  pwa: { offlineReady: false, updateAvailable: false, online: typeof navigator === 'undefined' ? true : navigator.onLine },
});

export function useApp<R>(selector: (s: AppState) => R): R {
  return useStore(appStore, selector);
}
