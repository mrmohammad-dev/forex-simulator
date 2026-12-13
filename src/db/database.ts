import Dexie, { type Table } from 'dexie';
import type { Account, ClosedTrade, PendingOrder, Position, Transaction, Watchlist, Candle } from '../types';
import type { SimSnapshot } from '../engine/simulator';

export interface KV {
  key: string;
  value: unknown;
}

export interface SimStateRecord {
  id: 'main';
  snapshot: SimSnapshot;
  live: Record<string, Candle | null>;
  savedAt: number;
}

/** One stored candle tier of one symbol. Candles are contiguous: time(i) = start + i * res. */
export interface CandleRecord {
  symbol: string;
  tier: number;
  res: number;
  start: number;
  o: number[];
  h: number[];
  l: number[];
  c: number[];
}

export const DB_NAME = 'fx-sim-terminal';

/**
 * IndexedDB schema (Dexie). Add a new `this.version(n)` block for every schema change;
 * Dexie migrates existing databases automatically and keeps their data. Use `.upgrade()` to
 * transform rows when a change requires it.
 */
export class ForexDB extends Dexie {
  accounts!: Table<Account, string>;
  positions!: Table<Position, [string, number]>;
  orders!: Table<PendingOrder, [string, number]>;
  closedTrades!: Table<ClosedTrade, [string, number]>;
  transactions!: Table<Transaction, number>;
  watchlists!: Table<Watchlist, string>;
  settings!: Table<KV, string>;
  simState!: Table<SimStateRecord, string>;
  candles!: Table<CandleRecord, [string, number]>;

  constructor(name: string = DB_NAME) {
    super(name);
    this.version(1).stores({
      accounts: 'id',
      positions: '[accountId+ticket], accountId, symbol',
      orders: '[accountId+ticket], accountId, status',
      closedTrades: '[accountId+ticket], accountId, closeTime',
      transactions: '++id, accountId, time',
      watchlists: 'id',
      settings: 'key',
      simState: 'id',
      candles: '[symbol+tier]',
    });
  }
}
