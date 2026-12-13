import type { Account, ClosedTrade, PendingOrder, Position, Transaction, Watchlist } from '../types';
import type { Changes, TradingState } from '../trading/engine';
import type { SymbolCandles } from '../engine/candles';
import type { SimSnapshot } from '../engine/simulator';
import { ALL_SYMBOLS } from '../engine/instruments';
import type { CandleRecord, ForexDB, KV, SimStateRecord } from './database';
import { tierRecords } from './candleRecords';

/** Thin persistence helpers around Dexie. All functions may throw; callers handle errors. */

/** Auto-increment tables must receive objects *without* an `id` key (an explicit undefined can be rejected by IndexedDB). */
export function withoutId(t: Transaction): Transaction {
  const copy: Transaction = { ...t };
  delete copy.id;
  return copy;
}

export interface AccountData {
  positions: Position[];
  orders: PendingOrder[];
  closed: ClosedTrade[];
  transactions: Transaction[];
}

export interface LoadedData {
  accounts: Account[];
  data: Map<string, AccountData>;
  watchlists: Watchlist[];
  settings: Map<string, unknown>;
  simState: SimStateRecord | undefined;
  candles: CandleRecord[];
}

export async function loadAll(db: ForexDB): Promise<LoadedData> {
  const [accounts, positions, orders, closed, transactions, watchlists, settings, simState, candles] = await Promise.all([
    db.accounts.toArray(),
    db.positions.toArray(),
    db.orders.toArray(),
    db.closedTrades.toArray(),
    db.transactions.toArray(),
    db.watchlists.toArray(),
    db.settings.toArray(),
    db.simState.get('main'),
    db.candles.toArray(),
  ]);
  const data = new Map<string, AccountData>();
  const bucket = (id: string): AccountData => {
    let d = data.get(id);
    if (!d) {
      d = { positions: [], orders: [], closed: [], transactions: [] };
      data.set(id, d);
    }
    return d;
  };
  for (const a of accounts) bucket(a.id);
  for (const p of positions) bucket(p.accountId).positions.push(p);
  for (const o of orders) bucket(o.accountId).orders.push(o);
  for (const c of closed) bucket(c.accountId).closed.push(c);
  for (const t of transactions) bucket(t.accountId).transactions.push(t);
  for (const d of data.values()) {
    d.positions.sort((a, b) => a.ticket - b.ticket);
    d.orders.sort((a, b) => a.ticket - b.ticket);
    d.closed.sort((a, b) => a.closeTime - b.closeTime || a.ticket - b.ticket);
    d.transactions.sort((a, b) => a.time - b.time || (a.id ?? 0) - (b.id ?? 0));
  }
  return {
    accounts: accounts.sort((a, b) => a.createdAt - b.createdAt),
    data,
    watchlists,
    settings: new Map(settings.map((s: KV) => [s.key, s.value])),
    simState,
    candles,
  };
}

/** Persist the incremental changes produced by one trading operation. */
export async function saveChanges(db: ForexDB, account: Account, changes: Changes): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.positions, db.orders, db.closedTrades, db.transactions],
    async () => {
      if (changes.account) await db.accounts.put(account);
      if (changes.positionsDelete.length > 0) {
        await db.positions.bulkDelete(changes.positionsDelete.map((t): [string, number] => [account.id, t]));
      }
      if (changes.positionsUpsert.length > 0) await db.positions.bulkPut(changes.positionsUpsert);
      if (changes.ordersUpsert.length > 0) await db.orders.bulkPut(changes.ordersUpsert);
      if (changes.closedAdd.length > 0) await db.closedTrades.bulkPut(changes.closedAdd);
      if (changes.transactionsAdd.length > 0) await db.transactions.bulkAdd(changes.transactionsAdd);
    },
  );
}

/** Replace all data of one account (used for reset and profile creation). */
export async function replaceAccountData(db: ForexDB, state: TradingState): Promise<void> {
  const id = state.account.id;
  await db.transaction(
    'rw',
    [db.accounts, db.positions, db.orders, db.closedTrades, db.transactions],
    async () => {
      await db.positions.where('accountId').equals(id).delete();
      await db.orders.where('accountId').equals(id).delete();
      await db.closedTrades.where('accountId').equals(id).delete();
      await db.transactions.where('accountId').equals(id).delete();
      await db.accounts.put(state.account);
      if (state.positions.length > 0) await db.positions.bulkPut(state.positions);
      if (state.orders.length > 0) await db.orders.bulkPut(state.orders);
      if (state.closed.length > 0) await db.closedTrades.bulkPut(state.closed);
      if (state.transactions.length > 0) {
        await db.transactions.bulkAdd(state.transactions.map(withoutId));
      }
    },
  );
}

export async function deleteAccountData(db: ForexDB, accountId: string): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.positions, db.orders, db.closedTrades, db.transactions],
    async () => {
      await db.positions.where('accountId').equals(accountId).delete();
      await db.orders.where('accountId').equals(accountId).delete();
      await db.closedTrades.where('accountId').equals(accountId).delete();
      await db.transactions.where('accountId').equals(accountId).delete();
      await db.accounts.delete(accountId);
    },
  );
}

export async function saveSetting(db: ForexDB, key: string, value: unknown): Promise<void> {
  await db.settings.put({ key, value });
}

export async function saveWatchlist(db: ForexDB, list: Watchlist): Promise<void> {
  await db.watchlists.put(list);
}

export interface SimulationSave {
  records: CandleRecord[];
  state: SimStateRecord;
}

/**
 * Capture simulation state and the changed candle tiers *synchronously* (so the saved
 * snapshot and candles always belong together), ready to be written later.
 */
export function prepareSimulationSave(
  snapshot: SimSnapshot,
  candles: Record<string, SymbolCandles>,
  dirty: Set<string>,
  force = false,
): SimulationSave {
  const records: CandleRecord[] = [];
  const live: SimStateRecord['live'] = {};
  for (const sym of ALL_SYMBOLS) {
    const sc = candles[sym];
    if (!sc) continue;
    live[sym] = sc.live ? { ...sc.live } : null;
    const tiers: number[] = [];
    for (let k = 0; k < sc.tiers.length; k++) if (force || dirty.has(`${sym}|${k}`)) tiers.push(k);
    if (tiers.length > 0) records.push(...tierRecords(sym, sc, tiers));
  }
  return { records, state: { id: 'main', snapshot, live, savedAt: Date.now() } };
}

export async function writeSimulation(db: ForexDB, save: SimulationSave): Promise<void> {
  await db.transaction('rw', [db.simState, db.candles], async () => {
    if (save.records.length > 0) await db.candles.bulkPut(save.records);
    await db.simState.put(save.state);
  });
}
