import type {
  Account,
  CurrencyCode,
  IndicatorSettings,
  Language,
  PendingKind,
  Preferences,
  Side,
  TimeframeId,
  Watchlist,
} from '../types';
import { appStore, type Toast } from '../store/appStore';
import { ForexDB } from '../db/database';
import {
  deleteAccountData,
  loadAll,
  prepareSimulationSave,
  replaceAccountData,
  saveChanges,
  saveSetting,
  saveWatchlist,
  writeSimulation,
  type LoadedData,
} from '../db/repository';
import { candlesFromRecords } from '../db/candleRecords';
import { createBackup, isValidSimState, parseBackup, readAllData, writeAllData, type BackupError } from '../db/backup';
import { DEFAULT_WATCHLIST, sanitizePreferences, sanitizeWatchlist } from '../db/defaults';
import { DEFAULT_INDICATORS, sanitizeIndicators } from '../indicators';
import { MarketSimulator, type SimSettings } from '../engine/simulator';
import { ALL_SYMBOLS, SPECS, isKnownSymbol } from '../engine/instruments';
import {
  adjustBalance,
  applyRollover,
  cancelOrder,
  changeLeverage,
  closeAllPositions,
  closePosition,
  createAccount,
  createTradingState,
  emptyChanges,
  hasChanges,
  modifyPendingOrder,
  modifyPosition,
  openMarketOrder,
  placePendingOrder,
  processQuotes,
  type CloseAllFilter,
  type Outcome,
  type TradeEvent,
  type TradingContext,
  type TradingState,
} from '../trading/engine';
import { calcAccountMetrics } from '../trading/margin';
import { fail, ok, type Result, type TradeError } from '../utils/result';
import { formatMoney, formatPrice } from '../utils/format';
import { randomSeed, uid } from '../utils/id';
import { dayOfWeekMon0 } from '../utils/time';
import { downloadText } from '../utils/download';
import { translate, translateError, type TKey, type TParams } from '../i18n/translate';

const FRAME_MS = 250;
const MAX_TICKS_PER_FRAME = 600;
const SAVE_INTERVAL_MS = 15_000;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Orchestrates everything that is not UI: boot, the simulation loop, trading operations on
 * every profile, persistence and backups. The UI reads `appStore` and calls these methods.
 */
export class AppController {
  private db: ForexDB | null = null;
  private sim: MarketSimulator | null = null;
  private states = new Map<string, TradingState>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastReal = 0;
  private acc = 0;
  private dirty = new Set<string>();
  private lastSave = 0;
  private chain: Promise<void> = Promise.resolve();
  private prefsTimer: ReturnType<typeof setTimeout> | null = null;
  private toastId = 1;
  private booted = false;
  private updateHandler: (() => void) | null = null;
  private frozen = false; // set before a reload that replaces the database (no more writes)

  // ------------------------------------------------------------------ helpers
  private tr(key: TKey, params?: TParams): string {
    return translate(appStore.get().prefs.language, key, params);
  }

  private toast(kind: Toast['kind'], text: string): void {
    const id = this.toastId++;
    appStore.set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, text }] }));
    setTimeout(() => this.dismissToast(id), kind === 'error' ? 7000 : 4000);
  }

  /** Show a trade error (e.g. from a failed close) as a toast. */
  reportError(e: TradeError): void {
    this.toast('error', translateError(appStore.get().prefs.language, e));
  }

  dismissToast(id: number): void {
    appStore.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  }

  private persist(job: (db: ForexDB) => Promise<unknown>): void {
    const db = this.db;
    if (!db || this.frozen) return;
    this.chain = this.chain
      .then(() => job(db))
      .then(() => {
        if (appStore.get().persistError) appStore.set({ persistError: null });
      })
      .catch((e: unknown) => {
        console.error('[persist]', e);
        appStore.set({ persistError: errMsg(e) });
      });
  }

  private ctx(): TradingContext {
    const sim = this.requireSim();
    const p = appStore.get().prefs;
    return { quotes: sim.quotes, now: Math.round(sim.simTime * 1000), lotLimits: p.lotLimits, minStopPips: p.minStopPips };
  }

  private requireSim(): MarketSimulator {
    if (!this.sim) throw new Error('Simulation not started');
    return this.sim;
  }

  private simSettings(p: Preferences): SimSettings {
    return { volatilityMultiplier: p.volatilityMultiplier, dynamicSpread: p.dynamicSpread, spreads: p.spreads };
  }

  private activeState(): TradingState | null {
    return this.states.get(appStore.get().prefs.activeAccountId) ?? null;
  }

  private accountList(): Account[] {
    return [...this.states.values()].map((s) => s.account).sort((a, b) => a.createdAt - b.createdAt);
  }

  // ------------------------------------------------------------------ boot
  async boot(): Promise<void> {
    if (this.booted) return;
    this.booted = true;
    try {
      await this.doBoot();
    } catch (e) {
      console.error('[boot]', e);
      appStore.set({ status: 'error', fatalError: errMsg(e) });
    }
  }

  private step(key: TKey): void {
    appStore.set({ bootStep: key, bootProgress: 0 });
  }

  private async doBoot(): Promise<void> {
    this.step('boot.storage');
    let loaded: LoadedData | null = null;
    try {
      const db = new ForexDB();
      await db.open();
      this.db = db;
      this.step('boot.loading');
      loaded = await loadAll(db);
    } catch (e) {
      console.error('[storage]', e);
      this.db = null;
      loaded = null;
      appStore.set({ storageOk: false, persistError: errMsg(e) });
    }

    const prefs = sanitizePreferences(loaded?.settings.get('prefs'));
    const indicators = sanitizeIndicators(loaded?.settings.get('indicators'));
    const wl = loaded?.watchlists.find((w) => w.id === 'default');
    const watchlist = wl ? sanitizeWatchlist(wl.symbols) : [...DEFAULT_WATCHLIST];
    appStore.set({ prefs, indicators, watchlist });

    // ---- market simulation: restore or create
    this.step('boot.market');
    const settings = this.simSettings(prefs);
    let sim: MarketSimulator | null = null;
    const rec = loaded?.simState;
    if (loaded && rec && isValidSimState(rec)) {
      const candles = candlesFromRecords(loaded.candles, rec.live);
      if (candles) {
        try {
          sim = MarketSimulator.restore(rec.snapshot, candles, settings);
        } catch (e) {
          console.error('[restore]', e);
        }
      }
    }
    let created = false;
    if (!sim) {
      created = true;
      sim = await MarketSimulator.createAsync(
        randomSeed(),
        Date.now() / 1000,
        settings,
        (progress) => appStore.set({ bootProgress: progress })
      );
    }
    this.sim = sim;
    appStore.set({ bootProgress: 1 });
    this.lastSave = Date.now();
    if (created) {
      const save = prepareSimulationSave(sim.snapshot(), sim.candles, new Set(), true);
      this.persist((db) => writeSimulation(db, save));
      if (rec) this.toast('warning', this.tr('toast.marketRegenerated'));
    }

    // ---- accounts and trading state
    this.step('boot.accounts');
    const nowMs = Math.round(sim.simTime * 1000);
    this.states.clear();
    if (loaded) {
      for (const account of loaded.accounts) {
        const d = loaded.data.get(account.id);
        const positions = d?.positions ?? [];
        const orders = d?.orders ?? [];
        const closed = d?.closed ?? [];
        const maxTicket = Math.max(1000, ...positions.map((p) => p.ticket), ...orders.map((o) => o.ticket), ...closed.map((c) => c.ticket));
        const acc: Account = { ...account, nextTicket: Math.max(account.nextTicket, maxTicket + 1) };
        this.states.set(acc.id, { account: acc, positions, orders, closed, transactions: d?.transactions ?? [] });
      }
    }
    if (this.states.size === 0) {
      const acc = createAccount(uid(), this.tr('profile.defaultName', { n: 1 }), {});
      const st = createTradingState(acc, nowMs);
      this.states.set(acc.id, st);
      this.persist((db) => replaceAccountData(db, st));
    }
    let active = prefs.activeAccountId;
    if (!this.states.has(active)) active = this.accountList()[0]?.id ?? '';
    const finalPrefs = { ...prefs, activeAccountId: active };
    appStore.set({ prefs: finalPrefs, accounts: this.accountList(), trading: this.states.get(active) ?? null });
    this.persist((db) => saveSetting(db, 'prefs', finalPrefs));
    if (!wl) this.persist((db) => saveWatchlist(db, { id: 'default', name: 'Default', symbols: watchlist } satisfies Watchlist));
    if (!loaded?.settings.has('indicators')) this.persist((db) => saveSetting(db, 'indicators', indicators));

    this.publish();
    appStore.set({ status: 'ready' });
    // ask the browser not to evict our IndexedDB data under storage pressure (granted automatically to installed PWAs)
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* not supported */
    }
    this.installLifecycleHooks();
    this.startLoop();
  }

  private installLifecycleHooks(): void {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.flush();
      else this.lastReal = performance.now();
    });
    window.addEventListener('pagehide', () => this.flush());
    window.addEventListener('online', () => appStore.set((s) => ({ pwa: { ...s.pwa, online: true } })));
    window.addEventListener('offline', () => appStore.set((s) => ({ pwa: { ...s.pwa, online: false } })));
  }

  // ------------------------------------------------------------------ simulation loop
  private startLoop(): void {
    if (this.timer) return;
    this.lastReal = performance.now();
    this.timer = setInterval(() => this.frame(), FRAME_MS);
  }

  private stopLoop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private frame(): void {
    try {
      const now = performance.now();
      const dtReal = Math.min(Math.max(now - this.lastReal, 0), 1000) / 1000; // never fast-forward after a stall
      this.lastReal = now;
      const prefs = appStore.get().prefs;
      if (document.hidden || prefs.paused || !this.sim) return;
      this.acc += dtReal * prefs.speed;
      let n = Math.floor(this.acc);
      if (n <= 0) return;
      this.acc -= n;
      if (n > MAX_TICKS_PER_FRAME) {
        n = MAX_TICKS_PER_FRAME;
        this.acc = 0;
      }
      this.runTicks(n);
      this.publish();
      if (Date.now() - this.lastSave > SAVE_INTERVAL_MS) this.saveSim();
    } catch (e) {
      console.error('[frame]', e);
    }
  }

  private runTicks(n: number): void {
    const sim = this.requireSim();
    for (let i = 0; i < n; i++) {
      const r = sim.step(1);
      for (const [sym, tiers] of r.touched) for (const k of tiers) this.dirty.add(`${sym}|${k}`);
      const ctx = this.ctx();
      if (r.dayRolled) {
        const multiplier = dayOfWeekMon0(r.time - 1) === 2 ? 3 : 1; // Wednesday rollover is charged triple
        for (const [id, st] of this.states) {
          const out = applyRollover(st, ctx, multiplier);
          if (hasChanges(out.changes)) this.commit(id, out, false);
        }
      }
      for (const [id, st] of this.states) {
        const out = processQuotes(st, ctx);
        if (out.events.length > 0) this.commit(id, out, true);
      }
    }
  }

  private publish(): void {
    const sim = this.requireSim();
    const st = appStore.get();
    const active = this.states.get(st.prefs.activeAccountId);
    const reference: Record<string, number> = {};
    for (const sym of ALL_SYMBOLS) {
      const ref = sim.reference24h(sym);
      if (ref !== null) reference[sym] = ref;
    }
    let metrics = null;
    let metricsError = false;
    if (active) {
      const m = calcAccountMetrics(active.account, active.positions, sim.quotes);
      if (m.ok) metrics = m.value;
      else metricsError = true;
    }
    appStore.set({
      quotes: sim.quotes,
      regimes: sim.regimes,
      reference,
      simTime: Math.round(sim.simTime * 1000),
      metrics,
      metricsError,
      tick: st.tick + 1,
    });
  }

  // ------------------------------------------------------------------ persistence
  private saveSim(force = false): void {
    const sim = this.sim;
    if (!sim) return;
    this.lastSave = Date.now();
    const dirty = this.dirty;
    this.dirty = new Set();
    const save = prepareSimulationSave(sim.snapshot(), sim.candles, dirty, force);
    this.persist((db) => writeSimulation(db, save));
  }

  private savePrefsSoon(): void {
    if (this.prefsTimer) clearTimeout(this.prefsTimer);
    this.prefsTimer = setTimeout(() => this.savePrefsNow(), 300);
  }

  private savePrefsNow(): void {
    if (this.prefsTimer) clearTimeout(this.prefsTimer);
    this.prefsTimer = null;
    const prefs = appStore.get().prefs;
    this.persist((db) => saveSetting(db, 'prefs', prefs));
  }

  /** Write everything that is pending (called when the page is hidden or closed). */
  flush(): void {
    if (!this.sim || this.frozen) return;
    this.saveSim();
    this.savePrefsNow();
  }

  // ------------------------------------------------------------------ committing trading outcomes
  private commit(accountId: string, out: Outcome, notify: boolean): void {
    this.states.set(accountId, out.state);
    if (hasChanges(out.changes)) this.persist((db) => saveChanges(db, out.state.account, out.changes));
    const patch: { accounts: Account[]; trading?: TradingState } = { accounts: this.accountList() };
    if (accountId === appStore.get().prefs.activeAccountId) patch.trading = out.state;
    appStore.set(patch);
    if (notify && accountId === appStore.get().prefs.activeAccountId) this.notify(out.state.account.currency, out.events);
  }

  private notify(currency: CurrencyCode, events: TradeEvent[]): void {
    const lang = appStore.get().prefs.language;
    const kindLabel = (k: PendingKind) => translate(lang, `order.kind.${k}` as TKey);
    for (const e of events) {
      switch (e.type) {
        case 'CLOSED': {
          const t = e.trade;
          const pnl = formatMoney(t.net, currency, { sign: true });
          const key = (t.reason === 'MANUAL' ? 'toast.closed' : `toast.closed.${t.reason}`) as TKey;
          this.toast(t.reason === 'STOP_OUT' ? 'error' : t.net >= 0 ? 'success' : 'warning', translate(lang, key, { symbol: SPECS[t.symbol]?.display ?? t.symbol, ticket: t.ticket, pnl }));
          break;
        }
        case 'OPENED': {
          const p = e.position;
          const spec = SPECS[p.symbol];
          if (!p.fromOrder) {
            this.toast('success', translate(lang, 'toast.opened', {
              side: translate(lang, p.side === 'BUY' ? 'side.BUY' : 'side.SELL'), lots: p.lots.toFixed(2),
              symbol: spec?.display ?? p.symbol, price: formatPrice(p.openPrice, spec?.digits ?? 5),
            }));
          }
          break;
        }
        case 'ORDER_FILLED': {
          const o = e.order;
          const spec = SPECS[o.symbol];
          this.toast('info', translate(lang, 'toast.orderFilled', {
            kind: kindLabel(o.kind), symbol: spec?.display ?? o.symbol, lots: o.lots.toFixed(2), price: formatPrice(o.price, spec?.digits ?? 5),
          }));
          break;
        }
        case 'ORDER_REJECTED':
          this.toast('warning', translate(lang, 'toast.orderRejected', {
            ticket: e.order.ticket, reason: translate(lang, `err.${e.order.note ?? 'INSUFFICIENT_MARGIN'}` as TKey, {}),
          }));
          break;
        default:
          break;
      }
    }
  }

  // ------------------------------------------------------------------ queries used by the UI
  getSeries(symbol: string, tf: TimeframeId) {
    return this.sim ? this.sim.getSeries(symbol, tf) : [];
  }
  getCurrent(symbol: string, tf: TimeframeId) {
    return this.sim ? this.sim.getCurrent(symbol, tf) : null;
  }
  getQuote(symbol: string) {
    return this.sim ? this.sim.quotes[symbol] : undefined;
  }
  getSimTimeMs(): number {
    return this.sim ? Math.round(this.sim.simTime * 1000) : 0;
  }
  getSeed(): number {
    return this.sim ? this.sim.seed : 0;
  }
  getAllStates(): TradingState[] {
    return [...this.states.values()];
  }

  // ------------------------------------------------------------------ trading actions
  private withActive(fn: (st: TradingState, ctx: TradingContext) => Result<Outcome>): Result<Outcome> {
    const st = this.activeState();
    if (!st || !this.sim) return fail('NO_QUOTE');
    const res = fn(st, this.ctx());
    if (res.ok) {
      this.commit(st.account.id, res.value, true);
      this.publish();
    }
    return res;
  }

  placeMarket(req: { symbol: string; side: Side; lots: number; sl: number | null; tp: number | null }): Result<Outcome> {
    return this.withActive((st, ctx) => openMarketOrder(st, req, ctx));
  }

  placePending(req: { symbol: string; kind: PendingKind; lots: number; price: number; sl: number | null; tp: number | null }): Result<Outcome> {
    const res = this.withActive((st, ctx) => placePendingOrder(st, req, ctx));
    if (res.ok) {
      const spec = SPECS[req.symbol];
      this.toast('info', this.tr('toast.orderPlaced', {
        kind: this.tr(`order.kind.${req.kind}` as TKey), symbol: spec?.display ?? req.symbol,
        lots: req.lots.toFixed(2), price: formatPrice(req.price, spec?.digits ?? 5),
      }));
    }
    return res;
  }

  closePosition(ticket: number): Result<Outcome> {
    return this.withActive((st, ctx) => closePosition(st, ticket, ctx, 'MANUAL'));
  }

  closeAll(filter: CloseAllFilter): number {
    const st = this.activeState();
    if (!st || !this.sim) return 0;
    const before = st.positions.length;
    const out = closeAllPositions(st, this.ctx(), filter);
    const closed = before - out.state.positions.length;
    if (closed > 0) {
      this.commit(st.account.id, out, false);
      this.publish();
      this.toast('success', this.tr('toast.closedMany', { n: closed }));
    }
    return closed;
  }

  modifyPosition(ticket: number, sl: number | null, tp: number | null): Result<Outcome> {
    const res = this.withActive((st, ctx) => modifyPosition(st, ticket, { sl, tp }, ctx));
    if (res.ok) this.toast('success', this.tr('toast.modified', { ticket }));
    return res;
  }

  modifyOrder(ticket: number, price: number, sl: number | null, tp: number | null): Result<Outcome> {
    const res = this.withActive((st, ctx) => modifyPendingOrder(st, ticket, { price, sl, tp }, ctx));
    if (res.ok) this.toast('success', this.tr('toast.modified', { ticket }));
    return res;
  }

  cancelOrder(ticket: number): Result<Outcome> {
    const res = this.withActive((st, ctx) => cancelOrder(st, ticket, ctx));
    if (res.ok) this.toast('info', this.tr('toast.orderCancelled', { ticket }));
    return res;
  }

  // ------------------------------------------------------------------ preferences
  setPrefs(patch: Partial<Preferences>): void {
    const prefs = sanitizePreferences({ ...appStore.get().prefs, ...patch });
    appStore.set({ prefs });
    if (this.sim) {
      this.sim.updateSettings(this.simSettings(prefs));
      this.publish();
    }
    this.savePrefsSoon();
  }

  setLanguage(language: Language): void {
    this.setPrefs({ language });
  }
  setSpeed(speed: number): void {
    this.acc = 0;
    this.setPrefs({ speed });
  }
  togglePause(): void {
    this.lastReal = performance.now();
    this.setPrefs({ paused: !appStore.get().prefs.paused });
  }
  selectSymbol(symbol: string): void {
    if (isKnownSymbol(symbol)) this.setPrefs({ selectedSymbol: symbol });
  }
  setTimeframe(timeframe: TimeframeId): void {
    this.setPrefs({ timeframe });
  }
  setSpread(symbol: string, pips: number | null): void {
    const spreads = { ...appStore.get().prefs.spreads };
    if (pips === null) delete spreads[symbol];
    else spreads[symbol] = pips;
    this.setPrefs({ spreads });
  }

  setIndicators(patch: Partial<IndicatorSettings>): void {
    const next = sanitizeIndicators({ ...appStore.get().indicators, ...patch });
    appStore.set({ indicators: next });
    this.persist((db) => saveSetting(db, 'indicators', next));
  }
  resetIndicators(): void {
    appStore.set({ indicators: DEFAULT_INDICATORS });
    this.persist((db) => saveSetting(db, 'indicators', DEFAULT_INDICATORS));
  }

  // ------------------------------------------------------------------ watchlist
  private setWatchlist(symbols: string[]): void {
    const list = sanitizeWatchlist(symbols);
    appStore.set({ watchlist: list });
    this.persist((db) => saveWatchlist(db, { id: 'default', name: 'Default', symbols: list }));
  }
  addToWatchlist(symbol: string): void {
    const cur = appStore.get().watchlist;
    if (isKnownSymbol(symbol) && !cur.includes(symbol)) this.setWatchlist([...cur, symbol]);
  }
  removeFromWatchlist(symbol: string): void {
    this.setWatchlist(appStore.get().watchlist.filter((s) => s !== symbol));
  }
  moveInWatchlist(symbol: string, dir: -1 | 1): void {
    const list = [...appStore.get().watchlist];
    const i = list.indexOf(symbol);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j] as string, list[i] as string];
    this.setWatchlist(list);
  }

  // ------------------------------------------------------------------ profiles / accounts
  private installState(st: TradingState, makeActive: boolean): void {
    this.states.set(st.account.id, st);
    this.persist((db) => replaceAccountData(db, st));
    appStore.set({ accounts: this.accountList() });
    if (makeActive) this.switchProfile(st.account.id);
  }

  createProfile(name: string, opts: { currency: CurrencyCode; initialBalance: number; leverage: number }): Result<string> {
    const clean = name.trim().slice(0, 40);
    if (!clean) return fail('INVALID_NAME');
    if (!Number.isFinite(opts.initialBalance) || opts.initialBalance < 100 || opts.initialBalance > 100_000_000) return fail('INVALID_AMOUNT');
    if (!Number.isFinite(opts.leverage) || opts.leverage < 1 || opts.leverage > 3000) return fail('INVALID_LEVERAGE');
    const acc = createAccount(uid(), clean, opts);
    this.installState(createTradingState(acc, this.getSimTimeMs()), true);
    this.toast('success', this.tr('toast.profileCreated', { name: clean }));
    return ok(acc.id);
  }

  switchProfile(id: string): void {
    const st = this.states.get(id);
    if (!st) return;
    appStore.set((s) => ({ prefs: { ...s.prefs, activeAccountId: id }, trading: st }));
    this.savePrefsSoon();
    if (this.sim) this.publish();
  }

  renameProfile(id: string, name: string): void {
    const st = this.states.get(id);
    const clean = name.trim().slice(0, 40);
    if (!st || !clean) return;
    this.commit(id, { state: { ...st, account: { ...st.account, name: clean } }, events: [], changes: { ...emptyChanges(), account: true } }, false);
  }

  deleteProfile(id: string): boolean {
    if (this.states.size <= 1 || !this.states.has(id)) return false;
    this.states.delete(id);
    this.persist((db) => deleteAccountData(db, id));
    const rest = this.accountList();
    appStore.set({ accounts: rest });
    if (appStore.get().prefs.activeAccountId === id) this.switchProfile(rest[0]?.id ?? '');
    return true;
  }

  resetAccount(id: string = appStore.get().prefs.activeAccountId): void {
    const st = this.states.get(id);
    if (!st) return;
    const fresh = createTradingState(st.account, this.getSimTimeMs());
    this.states.set(id, fresh);
    this.persist((db) => replaceAccountData(db, fresh));
    appStore.set({ accounts: this.accountList(), ...(id === appStore.get().prefs.activeAccountId ? { trading: fresh } : {}) });
    this.publish();
    this.toast('success', this.tr('toast.accountReset'));
  }

  updateAccount(id: string, patch: Partial<Pick<Account, 'initialBalance' | 'commissionPerLot' | 'stopOutLevel'>>): Result<true> {
    const st = this.states.get(id);
    if (!st) return fail('ACCOUNT_NOT_FOUND');
    const next = { ...st.account };
    if (patch.initialBalance !== undefined) {
      if (!Number.isFinite(patch.initialBalance) || patch.initialBalance < 100 || patch.initialBalance > 100_000_000) return fail('INVALID_AMOUNT');
      next.initialBalance = patch.initialBalance;
    }
    if (patch.commissionPerLot !== undefined) {
      if (!Number.isFinite(patch.commissionPerLot) || patch.commissionPerLot < 0 || patch.commissionPerLot > 1000) return fail('INVALID_AMOUNT');
      next.commissionPerLot = patch.commissionPerLot;
    }
    if (patch.stopOutLevel !== undefined) {
      if (!Number.isFinite(patch.stopOutLevel) || patch.stopOutLevel < 0 || patch.stopOutLevel > 100) return fail('INVALID_AMOUNT');
      next.stopOutLevel = patch.stopOutLevel;
    }
    this.commit(id, { state: { ...st, account: next }, events: [], changes: { ...emptyChanges(), account: true } }, false);
    this.publish();
    return ok(true);
  }

  setLeverage(leverage: number): Result<true> {
    const res = this.withActive((st, ctx) => changeLeverage(st, leverage, ctx));
    return res.ok ? ok(true) : res;
  }

  adjustBalance(amount: number): Result<true> {
    const res = this.withActive((st, ctx) => adjustBalance(st, amount, ctx));
    if (res.ok) this.toast('success', this.tr(amount > 0 ? 'toast.deposited' : 'toast.withdrawn'));
    return res.ok ? ok(true) : res;
  }

  // ------------------------------------------------------------------ market / data management
  /** Generate a brand-new synthetic market (only when nothing is open in any profile). */
  regenerateMarket(): Result<true> {
    for (const st of this.states.values()) {
      if (st.positions.length > 0 || st.orders.some((o) => o.status === 'PENDING')) return fail('HAS_OPEN_TRADES');
    }
    const prefs = appStore.get().prefs;
    const sim = MarketSimulator.create(randomSeed(), Date.now() / 1000, this.simSettings(prefs));
    this.sim = sim;
    this.dirty = new Set();
    const save = prepareSimulationSave(sim.snapshot(), sim.candles, new Set(), true);
    this.persist((db) => writeSimulation(db, save));
    this.publish();
    this.toast('success', this.tr('toast.marketRegenerated'));
    return ok(true);
  }

  hasOpenTrades(): boolean {
    for (const st of this.states.values()) {
      if (st.positions.length > 0 || st.orders.some((o) => o.status === 'PENDING')) return true;
    }
    return false;
  }

  async exportBackup(): Promise<Result<true>> {
    const db = this.db;
    if (!db) return fail('NO_STORAGE');
    this.saveSim(true);
    await this.chain;
    const data = await readAllData(db);
    const text = JSON.stringify(createBackup(data));
    const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
    downloadText(`fx-sim-backup-${stamp}.json`, text);
    this.toast('success', this.tr('toast.backupExported'));
    return ok(true);
  }

  /** Validate and import a backup file, then reload the app. */
  async importBackup(text: string): Promise<{ ok: true } | { ok: false; error: BackupError | 'NO_STORAGE'; detail?: string }> {
    const db = this.db;
    if (!db) return { ok: false, error: 'NO_STORAGE' };
    const parsed = parseBackup(text);
    if (!parsed.ok) return parsed.detail ? { ok: false, error: parsed.error, detail: parsed.detail } : { ok: false, error: parsed.error };
    this.stopLoop();
    try {
      await this.chain;
      this.frozen = true;
      await writeAllData(db, parsed.backup.data);
    } catch (e) {
      this.frozen = false;
      this.startLoop();
      return { ok: false, error: 'CORRUPT', detail: errMsg(e) };
    }
    window.location.reload();
    return { ok: true };
  }

  /** Delete the entire local database and reload. */
  async resetAllData(): Promise<void> {
    this.stopLoop();
    try {
      await this.chain;
      this.frozen = true;
      if (this.db) await this.db.delete();
    } catch (e) {
      console.error('[reset]', e);
    }
    window.location.reload();
  }

  retryStorage(): void {
    window.location.reload();
  }

  // ------------------------------------------------------------------ PWA hooks
  setUpdateHandler(fn: () => void): void {
    this.updateHandler = fn;
  }
  applyUpdate(): void {
    this.flush();
    this.updateHandler?.();
  }
  markOfflineReady(): void {
    appStore.set((s) => ({ pwa: { ...s.pwa, offlineReady: true } }));
    this.toast('success', this.tr('pwa.offlineReadyToast'));
  }
  markUpdateAvailable(): void {
    appStore.set((s) => ({ pwa: { ...s.pwa, updateAvailable: true } }));
  }
}

export const controller = new AppController();
