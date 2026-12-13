import type {
  Account,
  ClosedTrade,
  CloseReason,
  LotLimits,
  PendingKind,
  PendingOrder,
  Position,
  QuoteBook,
  Side,
  Transaction,
} from '../types';
import { getSpec } from '../engine/instruments';
import { fail, ok, type Result } from '../utils/result';
import { roundMoney } from '../utils/format';
import { validateLots } from './lots';
import { entryPrice, exitPrice, pendingTriggered, sideOfKind, slTpTrigger } from './execution';
import { calcAccountMetrics, requiredMargin, valuePosition } from './margin';
import { pipValue, profitInAccountCurrency } from './pnl';
import { validatePendingPrice, validateStops } from './validation';

/**
 * Stateless trading engine. Every operation takes the current TradingState and returns a
 * new one together with the events that happened and the database changes to persist.
 */

export interface TradingState {
  account: Account;
  positions: Position[];
  orders: PendingOrder[];
  closed: ClosedTrade[];
  transactions: Transaction[];
}

export interface TradingContext {
  quotes: QuoteBook;
  now: number; // simulated ms
  lotLimits: LotLimits;
  minStopPips: number;
}

export interface Changes {
  account: boolean;
  positionsUpsert: Position[];
  positionsDelete: number[];
  ordersUpsert: PendingOrder[];
  closedAdd: ClosedTrade[];
  transactionsAdd: Transaction[];
}

export type TradeEvent =
  | { type: 'OPENED'; position: Position }
  | { type: 'CLOSED'; trade: ClosedTrade }
  | { type: 'ORDER_PLACED'; order: PendingOrder }
  | { type: 'ORDER_FILLED'; order: PendingOrder; position: Position }
  | { type: 'ORDER_CANCELLED'; order: PendingOrder }
  | { type: 'ORDER_REJECTED'; order: PendingOrder }
  | { type: 'MODIFIED'; ticket: number }
  | { type: 'ORDER_MODIFIED'; ticket: number }
  | { type: 'SWAP'; ticket: number; amount: number };

export interface Outcome {
  state: TradingState;
  events: TradeEvent[];
  changes: Changes;
}

export function emptyChanges(): Changes {
  return { account: false, positionsUpsert: [], positionsDelete: [], ordersUpsert: [], closedAdd: [], transactionsAdd: [] };
}

export function hasChanges(c: Changes): boolean {
  return (
    c.account ||
    c.positionsUpsert.length > 0 ||
    c.positionsDelete.length > 0 ||
    c.ordersUpsert.length > 0 ||
    c.closedAdd.length > 0 ||
    c.transactionsAdd.length > 0
  );
}

export function mergeChanges(a: Changes, b: Changes): Changes {
  return {
    account: a.account || b.account,
    positionsUpsert: [...a.positionsUpsert, ...b.positionsUpsert],
    positionsDelete: [...a.positionsDelete, ...b.positionsDelete],
    ordersUpsert: [...a.ordersUpsert, ...b.ordersUpsert],
    closedAdd: [...a.closedAdd, ...b.closedAdd],
    transactionsAdd: [...a.transactionsAdd, ...b.transactionsAdd],
  };
}

export const DEFAULT_ACCOUNT_SETTINGS = {
  initialBalance: 10000,
  leverage: 100,
  commissionPerLot: 7,
  stopOutLevel: 50,
};

export function createAccount(
  id: string,
  name: string,
  opts: Partial<Pick<Account, 'currency' | 'initialBalance' | 'leverage' | 'commissionPerLot' | 'stopOutLevel'>> = {},
  createdAt = Date.now(),
): Account {
  return {
    id,
    name,
    currency: opts.currency ?? 'USD',
    initialBalance: opts.initialBalance ?? DEFAULT_ACCOUNT_SETTINGS.initialBalance,
    balance: opts.initialBalance ?? DEFAULT_ACCOUNT_SETTINGS.initialBalance,
    leverage: opts.leverage ?? DEFAULT_ACCOUNT_SETTINGS.leverage,
    commissionPerLot: opts.commissionPerLot ?? DEFAULT_ACCOUNT_SETTINGS.commissionPerLot,
    stopOutLevel: opts.stopOutLevel ?? DEFAULT_ACCOUNT_SETTINGS.stopOutLevel,
    createdAt,
    nextTicket: 1001,
  };
}

/** Fresh state for an account: balance = initial balance, no positions, one INITIAL transaction. */
export function createTradingState(account: Account, now: number): TradingState {
  const acc: Account = { ...account, balance: account.initialBalance, nextTicket: 1001 };
  return {
    account: acc,
    positions: [],
    orders: [],
    closed: [],
    transactions: [
      { accountId: acc.id, time: now, type: 'INITIAL', amount: acc.initialBalance, balanceAfter: acc.initialBalance },
    ],
  };
}

interface Work {
  s: TradingState;
  events: TradeEvent[];
  changes: Changes;
}

function startWork(state: TradingState): Work {
  return {
    s: {
      account: { ...state.account },
      positions: [...state.positions],
      orders: [...state.orders],
      closed: state.closed,
      transactions: state.transactions,
    },
    events: [],
    changes: emptyChanges(),
  };
}

function finish(w: Work): Outcome {
  return { state: w.s, events: w.events, changes: w.changes };
}

function addTransaction(w: Work, t: Omit<Transaction, 'accountId'>): void {
  const tx: Transaction = { accountId: w.s.account.id, ...t };
  w.s.transactions = [...w.s.transactions, tx];
  w.changes.transactionsAdd.push(tx);
}

function takeTicket(w: Work): number {
  const t = w.s.account.nextTicket;
  w.s.account.nextTicket = t + 1;
  w.changes.account = true;
  return t;
}

// ---------------------------------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------------------------------

interface OpenArgs {
  symbol: string;
  side: Side;
  lots: number;
  price: number;
  sl: number | null;
  tp: number | null;
  ticket: number;
  fromOrder?: PendingKind;
}

function openPositionInternal(w: Work, a: OpenArgs, ctx: TradingContext): Result<Position> {
  const spec = getSpec(a.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const acc = w.s.account;
  const margin = requiredMargin(spec, a.lots, acc.leverage, acc.currency, ctx.quotes);
  if (!margin.ok) return margin;
  const metrics = calcAccountMetrics(acc, w.s.positions, ctx.quotes);
  if (!metrics.ok) return metrics;
  if (margin.value > metrics.value.freeMargin + 1e-9) {
    return fail('INSUFFICIENT_MARGIN', {
      required: roundMoney(margin.value, acc.currency),
      free: roundMoney(Math.max(0, metrics.value.freeMargin), acc.currency),
    });
  }
  const commission = -roundMoney(acc.commissionPerLot * a.lots, acc.currency);
  const pos: Position = {
    accountId: acc.id,
    ticket: a.ticket,
    symbol: a.symbol,
    side: a.side,
    lots: a.lots,
    openPrice: a.price,
    openTime: ctx.now,
    sl: a.sl,
    tp: a.tp,
    swap: 0,
    commission: commission === 0 ? 0 : commission,
    ...(a.fromOrder ? { fromOrder: a.fromOrder } : {}),
  };
  w.s.positions.push(pos);
  w.changes.positionsUpsert.push(pos);
  w.events.push({ type: 'OPENED', position: pos });
  return ok(pos);
}

export interface MarketRequest {
  symbol: string;
  side: Side;
  lots: number;
  sl?: number | null;
  tp?: number | null;
}

/** Open a position at the current market (BUY at Ask, SELL at Bid). */
export function openMarketOrder(state: TradingState, req: MarketRequest, ctx: TradingContext): Result<Outcome> {
  const spec = getSpec(req.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const quote = ctx.quotes[req.symbol];
  if (!quote) return fail('NO_QUOTE');
  const lots = validateLots(req.lots, ctx.lotLimits);
  if (!lots.ok) return lots;
  const sl = req.sl ?? null;
  const tp = req.tp ?? null;
  const stops = validateStops(req.side, exitPrice(req.side, quote), sl, tp, spec, ctx.minStopPips);
  if (!stops.ok) return stops;

  const w = startWork(state);
  const ticket = w.s.account.nextTicket;
  const res = openPositionInternal(
    w,
    { symbol: req.symbol, side: req.side, lots: lots.value, price: entryPrice(req.side, quote), sl, tp, ticket },
    ctx,
  );
  if (!res.ok) return res;
  takeTicket(w);
  return ok(finish(w));
}

export interface PendingRequest {
  symbol: string;
  kind: PendingKind;
  lots: number;
  price: number;
  sl?: number | null;
  tp?: number | null;
}

export function placePendingOrder(state: TradingState, req: PendingRequest, ctx: TradingContext): Result<Outcome> {
  const spec = getSpec(req.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const quote = ctx.quotes[req.symbol];
  if (!quote) return fail('NO_QUOTE');
  const lots = validateLots(req.lots, ctx.lotLimits);
  if (!lots.ok) return lots;
  const pv = validatePendingPrice(req.kind, req.price, quote, spec, ctx.minStopPips);
  if (!pv.ok) return pv;
  const sl = req.sl ?? null;
  const tp = req.tp ?? null;
  const stops = validateStops(sideOfKind(req.kind), req.price, sl, tp, spec, ctx.minStopPips);
  if (!stops.ok) return stops;

  const w = startWork(state);
  const order: PendingOrder = {
    accountId: w.s.account.id,
    ticket: takeTicket(w),
    symbol: req.symbol,
    kind: req.kind,
    lots: lots.value,
    price: req.price,
    sl,
    tp,
    createdTime: ctx.now,
    status: 'PENDING',
  };
  w.s.orders.push(order);
  w.changes.ordersUpsert.push(order);
  w.events.push({ type: 'ORDER_PLACED', order });
  return ok(finish(w));
}

// ---------------------------------------------------------------------------------------------
// Closing
// ---------------------------------------------------------------------------------------------

function closeInternal(w: Work, pos: Position, price: number, reason: CloseReason, ctx: TradingContext): Result<ClosedTrade> {
  const spec = getSpec(pos.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const acc = w.s.account;
  const pr = profitInAccountCurrency(spec, pos.side, pos.openPrice, price, pos.lots, acc.currency, ctx.quotes);
  if (!pr.ok) return pr;
  const gross = roundMoney(pr.value, acc.currency);
  const net = roundMoney(gross + pos.swap + pos.commission, acc.currency);
  acc.balance = roundMoney(acc.balance + net, acc.currency);
  w.changes.account = true;

  w.s.positions = w.s.positions.filter((p) => p.ticket !== pos.ticket);
  w.changes.positionsDelete.push(pos.ticket);

  const trade: ClosedTrade = {
    accountId: acc.id,
    ticket: pos.ticket,
    symbol: pos.symbol,
    side: pos.side,
    lots: pos.lots,
    openPrice: pos.openPrice,
    closePrice: price,
    openTime: pos.openTime,
    closeTime: ctx.now,
    sl: pos.sl,
    tp: pos.tp,
    profit: gross,
    swap: pos.swap,
    commission: pos.commission,
    net,
    reason,
  };
  w.s.closed = [...w.s.closed, trade];
  w.changes.closedAdd.push(trade);
  addTransaction(w, { time: ctx.now, type: 'TRADE', amount: net, balanceAfter: acc.balance, ticket: pos.ticket });
  w.events.push({ type: 'CLOSED', trade });
  return ok(trade);
}

/** Close a position at market (BUY at Bid, SELL at Ask). */
export function closePosition(
  state: TradingState,
  ticket: number,
  ctx: TradingContext,
  reason: CloseReason = 'MANUAL',
): Result<Outcome> {
  const pos = state.positions.find((p) => p.ticket === ticket);
  if (!pos) return fail('POSITION_NOT_FOUND');
  const quote = ctx.quotes[pos.symbol];
  if (!quote) return fail('NO_QUOTE');
  const w = startWork(state);
  const res = closeInternal(w, pos, exitPrice(pos.side, quote), reason, ctx);
  if (!res.ok) return res;
  return ok(finish(w));
}

export type CloseAllFilter = 'all' | 'profit' | 'loss';

/** Close several positions at market; positions that cannot be valued are skipped. */
export function closeAllPositions(state: TradingState, ctx: TradingContext, filter: CloseAllFilter = 'all'): Outcome {
  const w = startWork(state);
  for (const pos of [...w.s.positions]) {
    const quote = ctx.quotes[pos.symbol];
    if (!quote) continue;
    if (filter !== 'all') {
      const v = valuePosition(pos, w.s.account, ctx.quotes);
      if (!v.ok) continue;
      if (filter === 'profit' && v.value.net <= 0) continue;
      if (filter === 'loss' && v.value.net >= 0) continue;
    }
    closeInternal(w, pos, exitPrice(pos.side, quote), 'MANUAL', ctx);
  }
  return finish(w);
}

// ---------------------------------------------------------------------------------------------
// Modifying / cancelling
// ---------------------------------------------------------------------------------------------

export function modifyPosition(
  state: TradingState,
  ticket: number,
  levels: { sl: number | null; tp: number | null },
  ctx: TradingContext,
): Result<Outcome> {
  const pos = state.positions.find((p) => p.ticket === ticket);
  if (!pos) return fail('POSITION_NOT_FOUND');
  const spec = getSpec(pos.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const quote = ctx.quotes[pos.symbol];
  if (!quote) return fail('NO_QUOTE');
  const stops = validateStops(pos.side, exitPrice(pos.side, quote), levels.sl, levels.tp, spec, ctx.minStopPips);
  if (!stops.ok) return stops;
  const w = startWork(state);
  const updated: Position = { ...pos, sl: levels.sl, tp: levels.tp };
  w.s.positions = w.s.positions.map((p) => (p.ticket === ticket ? updated : p));
  w.changes.positionsUpsert.push(updated);
  w.events.push({ type: 'MODIFIED', ticket });
  return ok(finish(w));
}

export function modifyPendingOrder(
  state: TradingState,
  ticket: number,
  patch: { price: number; sl: number | null; tp: number | null },
  ctx: TradingContext,
): Result<Outcome> {
  const order = state.orders.find((o) => o.ticket === ticket);
  if (!order) return fail('ORDER_NOT_FOUND');
  if (order.status !== 'PENDING') return fail('ORDER_NOT_PENDING');
  const spec = getSpec(order.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const quote = ctx.quotes[order.symbol];
  if (!quote) return fail('NO_QUOTE');
  const pv = validatePendingPrice(order.kind, patch.price, quote, spec, ctx.minStopPips);
  if (!pv.ok) return pv;
  const stops = validateStops(sideOfKind(order.kind), patch.price, patch.sl, patch.tp, spec, ctx.minStopPips);
  if (!stops.ok) return stops;
  const w = startWork(state);
  const updated: PendingOrder = { ...order, price: patch.price, sl: patch.sl, tp: patch.tp };
  w.s.orders = w.s.orders.map((o) => (o.ticket === ticket ? updated : o));
  w.changes.ordersUpsert.push(updated);
  w.events.push({ type: 'ORDER_MODIFIED', ticket });
  return ok(finish(w));
}

export function cancelOrder(state: TradingState, ticket: number, ctx: Pick<TradingContext, 'now'>): Result<Outcome> {
  const order = state.orders.find((o) => o.ticket === ticket);
  if (!order) return fail('ORDER_NOT_FOUND');
  if (order.status !== 'PENDING') return fail('ORDER_NOT_PENDING');
  const w = startWork(state);
  const updated: PendingOrder = { ...order, status: 'CANCELLED', closedTime: ctx.now };
  w.s.orders = w.s.orders.map((o) => (o.ticket === ticket ? updated : o));
  w.changes.ordersUpsert.push(updated);
  w.events.push({ type: 'ORDER_CANCELLED', order: updated });
  return ok(finish(w));
}

// ---------------------------------------------------------------------------------------------
// Market-driven processing
// ---------------------------------------------------------------------------------------------

function fillPending(w: Work, order: PendingOrder, ctx: TradingContext): void {
  const side = sideOfKind(order.kind);
  // Pending orders fill at their entry price once the market has reached it.
  const res = openPositionInternal(
    w,
    { symbol: order.symbol, side, lots: order.lots, price: order.price, sl: order.sl, tp: order.tp, ticket: order.ticket, fromOrder: order.kind },
    ctx,
  );
  let updated: PendingOrder;
  if (res.ok) {
    updated = { ...order, status: 'FILLED', closedTime: ctx.now };
    w.events.push({ type: 'ORDER_FILLED', order: updated, position: res.value });
  } else {
    updated = { ...order, status: 'REJECTED', closedTime: ctx.now, note: res.error.code };
    w.events.push({ type: 'ORDER_REJECTED', order: updated });
  }
  w.s.orders = w.s.orders.map((o) => (o.ticket === order.ticket ? updated : o));
  w.changes.ordersUpsert.push(updated);
}

function runStopOut(w: Work, ctx: TradingContext): void {
  for (let guard = 0; guard < 100; guard++) {
    const acc = w.s.account;
    const m = calcAccountMetrics(acc, w.s.positions, ctx.quotes);
    if (!m.ok) return;
    const { usedMargin, marginLevel } = m.value;
    if (usedMargin <= 0 || marginLevel === null || marginLevel >= acc.stopOutLevel) return;
    let worst: Position | null = null;
    let worstNet = Number.POSITIVE_INFINITY;
    for (const p of w.s.positions) {
      const v = valuePosition(p, acc, ctx.quotes);
      if (v.ok && v.value.net < worstNet) {
        worstNet = v.value.net;
        worst = p;
      }
    }
    const quote = worst ? ctx.quotes[worst.symbol] : undefined;
    if (!worst || !quote) return;
    if (!closeInternal(w, worst, exitPrice(worst.side, quote), 'STOP_OUT', ctx).ok) return;
  }
}

/**
 * Called for every simulated price update:
 *   1. triggers pending orders whose price was reached,
 *   2. closes positions whose stop loss / take profit was hit,
 *   3. enforces the stop-out level.
 */
export function processQuotes(state: TradingState, ctx: TradingContext): Outcome {
  const hasPending = state.orders.some((o) => o.status === 'PENDING');
  if (!hasPending && state.positions.length === 0) return { state, events: [], changes: emptyChanges() };

  const w = startWork(state);
  if (hasPending) {
    const pending = w.s.orders.filter((o) => o.status === 'PENDING').sort((a, b) => a.ticket - b.ticket);
    for (const order of pending) {
      const q = ctx.quotes[order.symbol];
      if (q && pendingTriggered(order.kind, order.price, q)) fillPending(w, order, ctx);
    }
  }
  for (const pos of [...w.s.positions]) {
    const q = ctx.quotes[pos.symbol];
    if (!q) continue;
    const trig = slTpTrigger(pos, q);
    if (!trig) continue;
    const level = trig === 'SL' ? pos.sl : pos.tp;
    if (level !== null) closeInternal(w, pos, level, trig, ctx);
  }
  if (w.s.positions.length > 0) runStopOut(w, ctx);

  if (w.events.length === 0) return { state, events: [], changes: emptyChanges() };
  return finish(w);
}

/** Daily rollover: charge (or credit) swap on every open position. `multiplier` is 3 for Wednesday. */
export function applyRollover(state: TradingState, ctx: TradingContext, multiplier = 1): Outcome {
  if (state.positions.length === 0) return { state, events: [], changes: emptyChanges() };
  const w = startWork(state);
  const acc = w.s.account;
  w.s.positions = w.s.positions.map((pos) => {
    const spec = getSpec(pos.symbol);
    if (!spec) return pos;
    const pv = pipValue(spec, pos.lots, acc.currency, ctx.quotes);
    if (!pv.ok) return pos;
    const pips = pos.side === 'BUY' ? spec.swapLongPips : spec.swapShortPips;
    const amount = roundMoney(pips * pv.value * multiplier, acc.currency);
    if (amount === 0) return pos;
    const updated: Position = { ...pos, swap: roundMoney(pos.swap + amount, acc.currency) };
    w.changes.positionsUpsert.push(updated);
    w.events.push({ type: 'SWAP', ticket: pos.ticket, amount });
    return updated;
  });
  return finish(w);
}

// ---------------------------------------------------------------------------------------------
// Balance operations
// ---------------------------------------------------------------------------------------------

/** Deposit (positive) or withdraw (negative) demo funds. */
export function adjustBalance(state: TradingState, amount: number, ctx: TradingContext): Result<Outcome> {
  if (!Number.isFinite(amount) || amount === 0) return fail('INVALID_AMOUNT');
  const acc = state.account;
  const rounded = roundMoney(amount, acc.currency);
  if (rounded === 0) return fail('INVALID_AMOUNT');
  const metrics = calcAccountMetrics(acc, state.positions, ctx.quotes);
  if (!metrics.ok) return metrics;
  if (rounded < 0 && -rounded > Math.max(0, metrics.value.freeMargin) + 1e-9) {
    return fail('WITHDRAW_TOO_LARGE', { free: roundMoney(Math.max(0, metrics.value.freeMargin), acc.currency) });
  }
  const w = startWork(state);
  w.s.account.balance = roundMoney(w.s.account.balance + rounded, acc.currency);
  w.changes.account = true;
  addTransaction(w, {
    time: ctx.now,
    type: rounded > 0 ? 'DEPOSIT' : 'WITHDRAWAL',
    amount: rounded,
    balanceAfter: w.s.account.balance,
  });
  return ok(finish(w));
}

/** Change leverage; rejected when the existing positions would no longer be covered. */
export function changeLeverage(state: TradingState, leverage: number, ctx: TradingContext): Result<Outcome> {
  if (!Number.isFinite(leverage) || leverage < 1 || leverage > 3000) return fail('INVALID_LEVERAGE');
  const candidate = { ...state.account, leverage };
  const m = calcAccountMetrics(candidate, state.positions, ctx.quotes);
  if (!m.ok) return m;
  if (m.value.usedMargin > 0 && m.value.freeMargin < 0) return fail('LEVERAGE_TOO_LOW');
  const w = startWork(state);
  w.s.account.leverage = leverage;
  w.changes.account = true;
  return ok(finish(w));
}
