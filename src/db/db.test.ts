import { describe, expect, it } from 'vitest';
import { generateHistory } from '../engine/history';
import { MarketSimulator } from '../engine/simulator';
import { allTierRecords, candlesFromRecords } from './candleRecords';
import { createBackup, parseBackup, type BackupData } from './backup';
import { DEFAULT_PREFERENCES, sanitizePreferences, sanitizeWatchlist } from './defaults';
import { createAccount, createTradingState } from '../trading/engine';

const NOW = Date.UTC(2026, 5, 1, 12, 0, 0) / 1000;

function sampleData(): BackupData {
  const sim = MarketSimulator.create(77, NOW);
  for (let i = 0; i < 130; i++) sim.step(1);
  const account = createAccount('a1', 'Main', {}, 1);
  const state = createTradingState(account, 5);
  return {
    accounts: [state.account],
    positions: [],
    orders: [],
    closedTrades: [],
    transactions: state.transactions,
    watchlists: [{ id: 'default', name: 'Default', symbols: ['EURUSD', 'GBPUSD'] }],
    settings: [{ key: 'prefs', value: DEFAULT_PREFERENCES }],
    simState: [
      {
        id: 'main',
        snapshot: sim.snapshot(),
        live: Object.fromEntries(Object.entries(sim.candles).map(([k, v]) => [k, v.live])),
        savedAt: 1,
      },
    ],
    candles: allTierRecords(sim.candles),
  };
}

describe('candle records', () => {
  it('round-trips the candle store through storable records', () => {
    const hist = generateHistory(5, NOW);
    const records = allTierRecords(hist.candles);
    expect(records).toHaveLength(40);
    const restored = candlesFromRecords(records)!;
    expect(restored).not.toBeNull();
    expect(restored.EURUSD!.tiers[3]!.c).toEqual(hist.candles.EURUSD!.tiers[3]!.c);
    expect(restored.GBPJPY!.tiers[0]!.start).toBe(hist.candles.GBPJPY!.tiers[0]!.start);
  });
  it('rejects incomplete or inconsistent data', () => {
    const records = allTierRecords(generateHistory(5, NOW).candles);
    expect(candlesFromRecords(records.slice(1))).toBeNull();
    const broken = records.map((r) => (r.symbol === 'EURUSD' && r.tier === 2 ? { ...r, start: r.start + 300 } : r));
    expect(candlesFromRecords(broken)).toBeNull();
    const nan = records.map((r) => (r.symbol === 'USDJPY' && r.tier === 3 ? { ...r, c: r.c.map(() => NaN) } : r));
    expect(candlesFromRecords(nan)).toBeNull();
  });
});

describe('backup export / import validation', () => {
  it('accepts its own export', () => {
    const data = sampleData();
    const text = JSON.stringify(createBackup(data, new Date(0)));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.backup.exportedAt).toBe('1970-01-01T00:00:00.000Z');
      expect(parsed.backup.data.accounts[0]!.name).toBe('Main');
      expect(parsed.backup.data.candles).toHaveLength(40);
    }
  });
  it('rejects invalid JSON, foreign files and newer schemas', () => {
    const r1 = parseBackup('not json');
    expect(!r1.ok && r1.error).toBe('INVALID_JSON');
    const r2 = parseBackup(JSON.stringify({ hello: 'world' }));
    expect(!r2.ok && r2.error).toBe('NOT_A_BACKUP');
    const ok = createBackup(sampleData());
    const r3 = parseBackup(JSON.stringify({ ...ok, schema: 99 }));
    expect(!r3.ok && r3.error).toBe('NEWER_SCHEMA');
  });
  it('rejects corrupted records without importing anything', () => {
    const base = sampleData();
    const bad1 = createBackup({ ...base, accounts: [{ ...base.accounts[0]!, balance: 'lots' as unknown as number }] });
    const r1 = parseBackup(JSON.stringify(bad1));
    expect(!r1.ok && r1.error).toBe('CORRUPT');
    const bad2 = createBackup({ ...base, candles: base.candles.slice(5) });
    const r2 = parseBackup(JSON.stringify(bad2));
    expect(!r2.ok && r2.error).toBe('CORRUPT');
    const bad3 = createBackup({ ...base, accounts: [] });
    expect(parseBackup(JSON.stringify(bad3)).ok).toBe(false);
    const missing = { ...createBackup(base), data: { ...base, positions: undefined } };
    expect(parseBackup(JSON.stringify(missing)).ok).toBe(false);
  });
});

describe('preference sanitising', () => {
  it('falls back to defaults for garbage and clamps values', () => {
    expect(sanitizePreferences(undefined)).toEqual(DEFAULT_PREFERENCES);
    const p = sanitizePreferences({
      language: 'fa', timeframe: 'H4', speed: 99999, volatilityMultiplier: 0, spreads: { EURUSD: 2, FAKE: 3, GBPUSD: -4 },
      lotLimits: { min: 0.1, max: 5, step: 0.1 }, selectedSymbol: 'nope',
    });
    expect(p.language).toBe('fa');
    expect(p.timeframe).toBe('H4');
    expect(p.speed).toBe(1000);
    expect(p.volatilityMultiplier).toBe(0.25);
    expect(p.spreads).toEqual({ EURUSD: 2, GBPUSD: 0 });
    expect(p.lotLimits).toEqual({ min: 0.1, max: 5, step: 0.1 });
    expect(p.selectedSymbol).toBe('EURUSD');
  });
  it('cleans the watchlist', () => {
    expect(sanitizeWatchlist(['EURUSD', 'EURUSD', 'BAD', 5, 'USDJPY'])).toEqual(['EURUSD', 'USDJPY']);
    expect(sanitizeWatchlist('x')).toHaveLength(10);
    expect(sanitizeWatchlist([])).toEqual([]);
  });
});
