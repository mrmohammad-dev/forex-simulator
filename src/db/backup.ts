import type { Account, ClosedTrade, PendingOrder, Position, Transaction, Watchlist } from '../types';
import { CURRENCIES } from '../types';
import { MAJOR_SYMBOLS } from '../engine/instruments';
import type { CandleRecord, ForexDB, KV, SimStateRecord } from './database';
import { candlesFromRecords } from './candleRecords';
import { withoutId } from './repository';

export const BACKUP_APP = 'fx-sim-terminal';
export const BACKUP_SCHEMA = 1;

export interface BackupData {
  accounts: Account[];
  positions: Position[];
  orders: PendingOrder[];
  closedTrades: ClosedTrade[];
  transactions: Transaction[];
  watchlists: Watchlist[];
  settings: KV[];
  simState: SimStateRecord[];
  candles: CandleRecord[];
}

export interface BackupFile {
  app: string;
  schema: number;
  exportedAt: string;
  data: BackupData;
}

export type BackupError = 'INVALID_JSON' | 'NOT_A_BACKUP' | 'NEWER_SCHEMA' | 'CORRUPT';
export type ParsedBackup = { ok: true; backup: BackupFile } | { ok: false; error: BackupError; detail?: string };

export function createBackup(data: BackupData, now: Date = new Date()): BackupFile {
  return { app: BACKUP_APP, schema: BACKUP_SCHEMA, exportedAt: now.toISOString(), data };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNumOrNull = (v: unknown): boolean => v === null || isNum(v);

function validAccount(a: unknown): boolean {
  return (
    isObj(a) && isStr(a.id) && a.id !== '' && isStr(a.name) && isStr(a.currency) &&
    (CURRENCIES as readonly string[]).includes(a.currency) && isNum(a.initialBalance) && isNum(a.balance) &&
    isNum(a.leverage) && a.leverage > 0 && isNum(a.commissionPerLot) && isNum(a.stopOutLevel) &&
    isNum(a.createdAt) && isNum(a.nextTicket)
  );
}
function validPosition(p: unknown): boolean {
  return (
    isObj(p) && isStr(p.accountId) && isNum(p.ticket) && isStr(p.symbol) && (p.side === 'BUY' || p.side === 'SELL') &&
    isNum(p.lots) && p.lots > 0 && isNum(p.openPrice) && isNum(p.openTime) && isNumOrNull(p.sl) && isNumOrNull(p.tp) &&
    isNum(p.swap) && isNum(p.commission)
  );
}
function validOrder(o: unknown): boolean {
  return (
    isObj(o) && isStr(o.accountId) && isNum(o.ticket) && isStr(o.symbol) &&
    ['BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP'].includes(o.kind as string) && isNum(o.lots) && isNum(o.price) &&
    isNumOrNull(o.sl) && isNumOrNull(o.tp) && isNum(o.createdTime) &&
    ['PENDING', 'FILLED', 'CANCELLED', 'REJECTED'].includes(o.status as string)
  );
}
function validClosed(t: unknown): boolean {
  return (
    isObj(t) && isStr(t.accountId) && isNum(t.ticket) && isStr(t.symbol) && (t.side === 'BUY' || t.side === 'SELL') &&
    isNum(t.lots) && isNum(t.openPrice) && isNum(t.closePrice) && isNum(t.openTime) && isNum(t.closeTime) &&
    isNum(t.profit) && isNum(t.swap) && isNum(t.commission) && isNum(t.net) && isStr(t.reason)
  );
}
function validTransaction(t: unknown): boolean {
  return isObj(t) && isStr(t.accountId) && isNum(t.time) && isStr(t.type) && isNum(t.amount) && isNum(t.balanceAfter);
}
function validWatchlist(w: unknown): boolean {
  return isObj(w) && isStr(w.id) && isStr(w.name) && Array.isArray(w.symbols) && w.symbols.every(isStr);
}
function validSetting(s: unknown): boolean {
  return isObj(s) && isStr(s.key);
}
export function isValidSimState(s: unknown): boolean {
  if (!isObj(s) || s.id !== 'main' || !isObj(s.snapshot)) return false;
  const snap = s.snapshot;
  if (snap.version !== 1 || !isNum(snap.seed) || !isNum(snap.simTime)) return false;
  if (!isObj(snap.rng) || !isNum(snap.rng.s) || !(snap.rng.spare === null || isNum(snap.rng.spare))) return false;
  if (!isObj(snap.model) || !isObj(snap.model.majors)) return false;
  const majors = snap.model.majors;
  return MAJOR_SYMBOLS.every((sym) => {
    const m = majors[sym];
    return isObj(m) && isNum(m.logP) && isNum(m.drift) && isNum(m.volLog);
  });
}

function checkArray(data: Record<string, unknown>, key: keyof BackupData, valid: (x: unknown) => boolean): string | null {
  const arr = data[key];
  if (!Array.isArray(arr)) return `${key}: not an array`;
  const bad = arr.findIndex((x) => !valid(x));
  return bad >= 0 ? `${key}[${bad}]: invalid record` : null;
}

/** Parse and strictly validate a backup file. Nothing is written until validation succeeds. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'INVALID_JSON' };
  }
  if (!isObj(raw) || raw.app !== BACKUP_APP || !isObj(raw.data)) return { ok: false, error: 'NOT_A_BACKUP' };
  if (!isNum(raw.schema) || raw.schema < 1) return { ok: false, error: 'NOT_A_BACKUP' };
  if (raw.schema > BACKUP_SCHEMA) return { ok: false, error: 'NEWER_SCHEMA' };
  // (older schemas would be migrated here; schema 1 is current)

  const data = raw.data;
  const checks: [keyof BackupData, (x: unknown) => boolean][] = [
    ['accounts', validAccount], ['positions', validPosition], ['orders', validOrder], ['closedTrades', validClosed],
    ['transactions', validTransaction], ['watchlists', validWatchlist], ['settings', validSetting],
    ['simState', isValidSimState], ['candles', (x) => isObj(x) && isStr(x.symbol) && isNum(x.tier) && isNum(x.start) && Array.isArray(x.o)],
  ];
  for (const [key, fn] of checks) {
    const problem = checkArray(data, key, fn);
    if (problem) return { ok: false, error: 'CORRUPT', detail: problem };
  }
  const typed = data as unknown as BackupData;
  if (typed.accounts.length === 0) return { ok: false, error: 'CORRUPT', detail: 'accounts: empty' };
  if (typed.simState.length !== 1) return { ok: false, error: 'CORRUPT', detail: 'simState: missing' };
  const sim = typed.simState[0] as SimStateRecord;
  const live = isObj(sim.live) ? sim.live : {};
  if (!candlesFromRecords(typed.candles, live)) return { ok: false, error: 'CORRUPT', detail: 'candles: inconsistent' };
  return { ok: true, backup: raw as unknown as BackupFile };
}

export async function readAllData(db: ForexDB): Promise<BackupData> {
  const [accounts, positions, orders, closedTrades, transactions, watchlists, settings, simState, candles] = await Promise.all([
    db.accounts.toArray(), db.positions.toArray(), db.orders.toArray(), db.closedTrades.toArray(),
    db.transactions.toArray(), db.watchlists.toArray(), db.settings.toArray(), db.simState.toArray(), db.candles.toArray(),
  ]);
  return { accounts, positions, orders, closedTrades, transactions, watchlists, settings, simState, candles };
}

/** Replace the whole database content with a (validated) backup, atomically. */
export async function writeAllData(db: ForexDB, data: BackupData): Promise<void> {
  await db.transaction(
    'rw',
    [db.accounts, db.positions, db.orders, db.closedTrades, db.transactions, db.watchlists, db.settings, db.simState, db.candles],
    async () => {
      await Promise.all([
        db.accounts.clear(), db.positions.clear(), db.orders.clear(), db.closedTrades.clear(), db.transactions.clear(),
        db.watchlists.clear(), db.settings.clear(), db.simState.clear(), db.candles.clear(),
      ]);
      await db.accounts.bulkPut(data.accounts);
      await db.positions.bulkPut(data.positions);
      await db.orders.bulkPut(data.orders);
      await db.closedTrades.bulkPut(data.closedTrades);
      await db.transactions.bulkAdd(data.transactions.map(withoutId));
      await db.watchlists.bulkPut(data.watchlists);
      await db.settings.bulkPut(data.settings);
      await db.simState.bulkPut(data.simState);
      await db.candles.bulkPut(data.candles);
    },
  );
}
