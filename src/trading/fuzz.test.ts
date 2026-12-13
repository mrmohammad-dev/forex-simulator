import { describe, expect, it } from 'vitest';
import { MarketSimulator } from '../engine/simulator';
import { Rng } from '../engine/rng';
import { SPECS, ALL_SYMBOLS } from '../engine/instruments';
import { DEFAULT_LOT_LIMITS } from './lots';
import { calcAccountMetrics } from './margin';
import { pendingTriggered, slTpTrigger } from './execution';
import {
  adjustBalance, cancelOrder, closePosition, createAccount, createTradingState, modifyPosition,
  openMarketOrder, placePendingOrder, processQuotes, applyRollover, type TradingContext, type TradingState,
} from './engine';
import type { PendingKind, Side } from '../types';

const NOW = Date.UTC(2026, 2, 3, 22, 55, 0) / 1000;

/** Randomised end-to-end run: the real market simulator drives the stateless trading engine. */
async function run(seed: number, ticks: number): Promise<{ state: TradingState; opened: number }> {
  const sim = MarketSimulator.create(seed, NOW);
  const rng = new Rng(seed ^ 0x9e3779b9);
  let state = createTradingState(createAccount('fuzz', 'Fuzz', { leverage: [30, 100, 500][seed % 3] as number }, 0), 0);
  let opened = 0;
  const ctxOf = (): TradingContext => ({ quotes: sim.quotes, now: Math.round(sim.simTime * 1000), lotLimits: DEFAULT_LOT_LIMITS, minStopPips: 1 });

  for (let i = 0; i < ticks; i++) {
    if (i > 0 && i % 100 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    const r = sim.step(1);
    let ctx = ctxOf();
    if (r.dayRolled) state = applyRollover(state, ctx, 1).state;
    state = processQuotes(state, ctx).state;

    // invariants that must hold after every processed tick
    for (const p of state.positions) {
      const q = ctx.quotes[p.symbol]!;
      expect(slTpTrigger(p, q)).toBeNull();
    }
    for (const o of state.orders) if (o.status === 'PENDING') expect(pendingTriggered(o.kind, o.price, ctx.quotes[o.symbol]!)).toBe(false);
    const m = calcAccountMetrics(state.account, state.positions, ctx.quotes);
    expect(m.ok).toBe(true);
    if (m.ok && m.value.usedMargin > 0) expect(m.value.marginLevel! >= state.account.stopOutLevel - 1e-6).toBe(true);

    if (i % 7 !== 0) continue;
    // random user action
    const sym = ALL_SYMBOLS[Math.floor(rng.next() * ALL_SYMBOLS.length)] as string;
    const spec = SPECS[sym]!;
    const q = ctx.quotes[sym]!;
    const side: Side = rng.next() < 0.5 ? 'BUY' : 'SELL';
    const lots = [0.01, 0.05, 0.1, 0.5, 1, 3][Math.floor(rng.next() * 6)] as number;
    const pip = spec.pipSize;
    const act = rng.next();
    ctx = ctxOf();
    if (act < 0.4) {
      const slPips = 2 + Math.floor(rng.next() * 25);
      const entry = side === 'BUY' ? q.bid : q.ask;
      const sl = rng.next() < 0.6 ? Number((side === 'BUY' ? entry - slPips * pip : entry + slPips * pip).toFixed(spec.digits)) : null;
      const tp = rng.next() < 0.6 ? Number((side === 'BUY' ? entry + slPips * pip : entry - slPips * pip).toFixed(spec.digits)) : null;
      const res = openMarketOrder(state, { symbol: sym, side, lots, sl, tp }, ctx);
      if (res.ok) {
        state = res.value.state;
        opened++;
      }
    } else if (act < 0.6) {
      const kinds: PendingKind[] = ['BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP'];
      const kind = kinds[Math.floor(rng.next() * 4)] as PendingKind;
      const d = (3 + Math.floor(rng.next() * 15)) * pip;
      const price = Number((kind === 'BUY_LIMIT' ? q.ask - d : kind === 'SELL_LIMIT' ? q.bid + d : kind === 'BUY_STOP' ? q.ask + d : q.bid - d).toFixed(spec.digits));
      const res = placePendingOrder(state, { symbol: sym, kind, lots, price }, ctx);
      if (res.ok) state = res.value.state;
    } else if (act < 0.75 && state.positions.length > 0) {
      const p = state.positions[Math.floor(rng.next() * state.positions.length)]!;
      const res = closePosition(state, p.ticket, ctx);
      if (res.ok) state = res.value.state;
    } else if (act < 0.85 && state.positions.length > 0) {
      const p = state.positions[Math.floor(rng.next() * state.positions.length)]!;
      const res = modifyPosition(state, p.ticket, { sl: null, tp: null }, ctx);
      if (res.ok) state = res.value.state;
    } else if (act < 0.93) {
      const pend = state.orders.filter((o) => o.status === 'PENDING');
      if (pend.length > 0) {
        const res = cancelOrder(state, (pend[0] as { ticket: number }).ticket, ctx);
        if (res.ok) state = res.value.state;
      }
    } else {
      const res = adjustBalance(state, rng.next() < 0.5 ? 250 : -100, ctx);
      if (res.ok) state = res.value.state;
    }
  }
  return { state, opened };
}

describe('randomised simulation + trading run (invariants)', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: balance, history and tickets stay consistent`, async () => {
      const { state, opened } = await run(seed, 2500);
      expect(opened).toBeGreaterThan(5);
      const acc = state.account;
      expect(Number.isFinite(acc.balance)).toBe(true);
      // balance == sum of all transactions == last balanceAfter
      const sum = state.transactions.reduce((a, t) => a + t.amount, 0);
      expect(Math.abs(sum - acc.balance) < 0.011 * Math.max(1, state.transactions.length)).toBe(true);
      const last = state.transactions[state.transactions.length - 1]!;
      expect(last.balanceAfter).toBe(acc.balance);
      // every closed trade has exactly one TRADE transaction with the same amount
      const tradeTx = state.transactions.filter((t) => t.type === 'TRADE');
      expect(tradeTx.length).toBe(state.closed.length);
      expect(Math.abs(tradeTx.reduce((a, t) => a + t.amount, 0) - state.closed.reduce((a, c) => a + c.net, 0)) < 1e-6).toBe(true);
      for (const c of state.closed) expect(Math.abs(c.profit + c.swap + c.commission - c.net) < 0.011).toBe(true);
      // tickets are unique across positions, orders and closed trades (a filled order keeps its ticket)
      const tickets = [...state.positions.map((p) => p.ticket), ...state.closed.map((c) => c.ticket)];
      expect(new Set(tickets).size).toBe(tickets.length);
      const orderTickets = state.orders.map((o) => o.ticket);
      expect(new Set(orderTickets).size).toBe(orderTickets.length);
      expect(acc.nextTicket).toBeGreaterThan(Math.max(1000, ...tickets, ...orderTickets));
      // every filled order produced a position or closed trade
      for (const o of state.orders.filter((x) => x.status === 'FILLED')) {
        expect(tickets.includes(o.ticket)).toBe(true);
      }
    });
  }
});
