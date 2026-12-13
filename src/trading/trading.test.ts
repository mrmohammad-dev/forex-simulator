import { describe, expect, it } from 'vitest';
import { SPECS } from '../engine/instruments';
import { makeQuote, spreadPrice } from '../engine/spread';
import { distanceInPips, pipsToPrice, priceToPips, pointSize } from './pips';
import { DEFAULT_LOT_LIMITS, STANDARD_LOTS, roundLots, validateLots } from './lots';
import { convertAmount, getConversionRate } from './conversion';
import { entryPrice, exitPrice, pendingTriggered, slTpTrigger } from './execution';
import { grossProfitQuote, pipValue, profitInAccountCurrency } from './pnl';
import { calcAccountMetrics, requiredMargin } from './margin';
import { validatePendingPrice, validateStops } from './validation';
import {
  adjustBalance,
  applyRollover,
  cancelOrder,
  changeLeverage,
  closeAllPositions,
  closePosition,
  modifyPendingOrder,
  modifyPosition,
  openMarketOrder,
  placePendingOrder,
  processQuotes,
  type Outcome,
  type TradingState,
} from './engine';
import { computeStatistics } from './statistics';
import { freshState, makeBook, makeCtx, quote } from './testUtils';
import type { ClosedTrade, Position } from '../types';
import type { Result } from '../utils/result';

const EURUSD = SPECS.EURUSD!;
const USDJPY = SPECS.USDJPY!;

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code}`);
  return r.value;
}
function openBuy(state: TradingState, lots: number, bid = 1.1, extra: { sl?: number; tp?: number } = {}): Outcome {
  const ctx = makeCtx(makeBook({ EURUSD: bid }));
  return must(openMarketOrder(state, { symbol: 'EURUSD', side: 'BUY', lots, ...extra }, ctx));
}

describe('pips', () => {
  it('uses 0.0001 for standard pairs and 0.01 for JPY pairs', () => {
    expect(EURUSD.pipSize).toBe(0.0001);
    expect(USDJPY.pipSize).toBe(0.01);
    expect(SPECS.EURJPY!.pipSize).toBe(0.01);
    expect(SPECS.GBPJPY!.pipSize).toBe(0.01);
    expect(pointSize(EURUSD)).toBeCloseTo(0.00001, 12);
    expect(pointSize(USDJPY)).toBeCloseTo(0.001, 12);
  });
  it('converts between price distance and pips', () => {
    expect(priceToPips(EURUSD, 0.0025)).toBeCloseTo(25, 9);
    expect(priceToPips(USDJPY, 0.5)).toBeCloseTo(50, 9);
    expect(pipsToPrice(EURUSD, 10)).toBeCloseTo(0.001, 12);
    expect(pipsToPrice(USDJPY, 10)).toBeCloseTo(0.1, 12);
    expect(distanceInPips(EURUSD, 1.1, 1.10123)).toBe(12.3);
    expect(distanceInPips(USDJPY, 150, 149.55)).toBe(-45);
  });
});

describe('lots', () => {
  it('offers the standard lot sizes', () => {
    expect([...STANDARD_LOTS]).toEqual([0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5]);
  });
  it('validates lot sizes against configurable limits', () => {
    expect(validateLots(0.37, DEFAULT_LOT_LIMITS).ok).toBe(true);
    const bad = (v: number) => {
      const r = validateLots(v, DEFAULT_LOT_LIMITS);
      return r.ok ? 'ok' : r.error.code;
    };
    expect(bad(0)).toBe('LOTS_INVALID');
    expect(bad(-1)).toBe('LOTS_INVALID');
    expect(bad(NaN)).toBe('LOTS_INVALID');
    expect(bad(0.005)).toBe('LOTS_BELOW_MIN');
    expect(bad(101)).toBe('LOTS_ABOVE_MAX');
    expect(bad(0.015)).toBe('LOTS_STEP');
    const custom = { min: 0.1, max: 3, step: 0.1 };
    expect(validateLots(0.05, custom).ok).toBe(false);
    expect(validateLots(3.1, custom).ok).toBe(false);
    expect(validateLots(2.5, custom).ok).toBe(true);
  });
  it('snaps floating point noise', () => {
    expect(roundLots(0.1 + 0.2)).toBe(0.3);
    expect(roundLots(1.005, 0.01)).toBe(1.01);
  });
});

describe('spread', () => {
  it('is quantised to points and follows the configured pips', () => {
    expect(spreadPrice(EURUSD, 1.0)).toBeCloseTo(0.0001, 12);
    expect(spreadPrice(USDJPY, 1.1)).toBeCloseTo(0.011, 12);
    expect(spreadPrice(EURUSD, 0)).toBeCloseTo(0.00001, 12); // never below one point
  });
  it('widens only when dynamic spread is on and volatility is high', () => {
    expect(spreadPrice(EURUSD, 1, 2.2, false)).toBeCloseTo(0.0001, 12);
    expect(spreadPrice(EURUSD, 1, 1.0, true)).toBeCloseTo(0.0001, 12);
    expect(spreadPrice(EURUSD, 1, 2.2, true)).toBeCloseTo(0.00016, 12);
  });
  it('builds a quote where ask - bid equals the spread', () => {
    const q = makeQuote(EURUSD, 1.1, spreadPrice(EURUSD, 1.5), 0);
    expect(q.bid).toBe(1.1);
    expect(q.ask).toBeCloseTo(1.10015, 10);
  });
});

describe('BUY / SELL execution prices', () => {
  const q = quote('EURUSD', 1.1, 1);
  it('BUY opens at Ask and closes at Bid', () => {
    expect(entryPrice('BUY', q)).toBe(q.ask);
    expect(exitPrice('BUY', q)).toBe(q.bid);
  });
  it('SELL opens at Bid and closes at Ask', () => {
    expect(entryPrice('SELL', q)).toBe(q.bid);
    expect(exitPrice('SELL', q)).toBe(q.ask);
  });
  it('market orders use those prices', () => {
    const buy = openBuy(freshState(), 0.1);
    expect(buy.state.positions[0]!.openPrice).toBe(1.1001);
    const ctx = makeCtx(makeBook());
    const sell = must(openMarketOrder(freshState(), { symbol: 'EURUSD', side: 'SELL', lots: 0.1 }, ctx));
    expect(sell.state.positions[0]!.openPrice).toBe(1.1);
  });
});

describe('profit and loss', () => {
  it('computes quote-currency profit for BUY and SELL', () => {
    expect(grossProfitQuote('BUY', 1.1, 1.101, 1, 100000)).toBeCloseTo(100, 6);
    expect(grossProfitQuote('SELL', 1.1, 1.101, 1, 100000)).toBeCloseTo(-100, 6);
    expect(grossProfitQuote('SELL', 1.1, 1.099, 0.5, 100000)).toBeCloseTo(50, 6);
  });
  it('converts JPY profit into USD using the simulated rate', () => {
    const book = makeBook({ USDJPY: 150.5 }, 1);
    const r = must(profitInAccountCurrency(USDJPY, 'BUY', 150, 150.5, 1, 'USD', book));
    // 0.5 yen * 100,000 = 50,000 JPY; converted at mid 150.505
    expect(r).toBeCloseTo(50000 / 150.505, 6);
  });
  it('pip value: $10 per lot on EURUSD, ~$6.67 on USDJPY at 150', () => {
    const book = makeBook();
    expect(must(pipValue(EURUSD, 1, 'USD', book))).toBeCloseTo(10, 9);
    expect(must(pipValue(USDJPY, 1, 'USD', book))).toBeCloseTo(1000 / 150.005, 4);
  });
});

describe('currency conversion', () => {
  const book = makeBook();
  it('uses direct, inverse and multi-hop paths', () => {
    expect(getConversionRate('USD', 'USD', book)).toBe(1);
    expect(getConversionRate('EUR', 'USD', book)).toBeCloseTo(1.10005, 8);
    expect(getConversionRate('USD', 'EUR', book)).toBeCloseTo(1 / 1.10005, 8);
    const audcad = getConversionRate('AUD', 'CAD', book);
    expect(audcad).toBeCloseTo(0.65005 * 1.35005, 8);
    expect(convertAmount(100, 'GBP', 'JPY', book)).not.toBeNull();
  });
  it('returns null when no path exists instead of guessing', () => {
    expect(getConversionRate('USD', 'JPY', {})).toBeNull();
    expect(getConversionRate('NZD', 'CHF', { EURUSD: quote('EURUSD', 1.1) })).toBeNull();
    const r = profitInAccountCurrency(USDJPY, 'BUY', 150, 151, 1, 'USD', {});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe('NO_CONVERSION');
  });
  it('converts profit for a non-USD account (EUR)', () => {
    const r = must(profitInAccountCurrency(EURUSD, 'BUY', 1.1, 1.101, 1, 'EUR', book));
    expect(r).toBeCloseTo(100 / 1.10005, 6);
  });
});

describe('margin', () => {
  const book = makeBook();
  it('EURUSD: notional / leverage converted to USD', () => {
    expect(must(requiredMargin(EURUSD, 1, 100, 'USD', book))).toBeCloseTo(1100.05, 6);
    expect(must(requiredMargin(EURUSD, 0.1, 500, 'USD', book))).toBeCloseTo(22.001, 6);
  });
  it('USD-base pair: margin is lots * 100000 / leverage in USD', () => {
    expect(must(requiredMargin(USDJPY, 1, 100, 'USD', book))).toBeCloseTo(1000, 9);
  });
  it('cross pair: base currency is converted to the account currency', () => {
    expect(must(requiredMargin(SPECS.EURJPY!, 1, 100, 'USD', book))).toBeCloseTo(1100.05, 6);
  });
  it('rejects invalid leverage', () => {
    expect(requiredMargin(EURUSD, 1, 0, 'USD', book).ok).toBe(false);
  });
  it('computes equity, used margin, free margin and margin level', () => {
    const opened = openBuy(freshState(), 1, 1.1);
    const m = must(calcAccountMetrics(opened.state.account, opened.state.positions, makeBook({ EURUSD: 1.101 })));
    // open 1.1001, bid now 1.101 -> +$90 gross, commission -$7
    expect(m.floatingGross).toBeCloseTo(90, 6);
    expect(m.floatingCommission).toBe(-7);
    expect(m.equity).toBeCloseTo(10000 + 90 - 7, 6);
    expect(m.usedMargin).toBeCloseTo(1101.05, 2); // margin follows the current mid (1.10105)
    expect(m.freeMargin).toBeCloseTo(m.equity - m.usedMargin, 9);
    expect(m.marginLevel).toBeCloseTo((m.equity / m.usedMargin) * 100, 9);
  });
  it('has no margin level without positions', () => {
    const m = must(calcAccountMetrics(freshState().account, [], book));
    expect(m.marginLevel).toBeNull();
    expect(m.equity).toBe(10000);
  });
});

describe('opening orders: validation', () => {
  it('rejects invalid lot sizes', () => {
    const ctx = makeCtx(makeBook());
    for (const lots of [0, -1, NaN, 0.001, 0.015, 1000]) {
      const r = openMarketOrder(freshState(), { symbol: 'EURUSD', side: 'BUY', lots }, ctx);
      expect(r.ok).toBe(false);
    }
  });
  it('rejects unknown symbols and missing quotes', () => {
    const ctx = makeCtx(makeBook());
    const a = openMarketOrder(freshState(), { symbol: 'XXXYYY', side: 'BUY', lots: 0.1 }, ctx);
    expect(!a.ok && a.error.code).toBe('UNKNOWN_SYMBOL');
    const b = openMarketOrder(freshState(), { symbol: 'EURUSD', side: 'BUY', lots: 0.1 }, makeCtx({}));
    expect(!b.ok && b.error.code).toBe('NO_QUOTE');
  });
  it('rejects orders without enough free margin', () => {
    const ctx = makeCtx(makeBook());
    const r = openMarketOrder(freshState(), { symbol: 'EURUSD', side: 'BUY', lots: 50 }, ctx);
    expect(!r.ok && r.error.code).toBe('INSUFFICIENT_MARGIN');
    // 9 lots fit (~$9.9k margin), a further 0.5 lot does not
    const first = openBuy(freshState(), 9);
    const second = openMarketOrder(first.state, { symbol: 'EURUSD', side: 'BUY', lots: 0.5 }, ctx);
    expect(!second.ok && second.error.code).toBe('INSUFFICIENT_MARGIN');
  });
  it('validates stop loss / take profit sides and distance', () => {
    const q = quote('EURUSD', 1.1, 1);
    const ctx = makeCtx({ EURUSD: q });
    const bad = (side: 'BUY' | 'SELL', sl: number | null, tp: number | null) => {
      const r = openMarketOrder(freshState(), { symbol: 'EURUSD', side, lots: 0.1, sl, tp }, ctx);
      return r.ok ? 'ok' : r.error.code;
    };
    expect(bad('BUY', 1.101, null)).toBe('SL_MUST_BE_BELOW');
    expect(bad('BUY', 1.09995, null)).toBe('SL_MUST_BE_BELOW'); // closer than the minimum distance
    expect(bad('BUY', null, 1.099)).toBe('TP_MUST_BE_ABOVE');
    expect(bad('SELL', 1.099, null)).toBe('SL_MUST_BE_ABOVE');
    expect(bad('SELL', null, 1.101)).toBe('TP_MUST_BE_BELOW');
    expect(bad('BUY', 1.098, 1.102)).toBe('ok');
    expect(bad('SELL', 1.102, 1.098)).toBe('ok');
    expect(validateStops('BUY', 1.1, NaN, null, EURUSD, 1).ok).toBe(false);
  });
});

describe('opening and closing positions / account balance', () => {
  it('open then close updates balance, history, transactions and tickets', () => {
    const opened = openBuy(freshState(), 1, 1.1);
    const pos = opened.state.positions[0]!;
    expect(pos.ticket).toBe(1001);
    expect(pos.commission).toBe(-7);
    expect(opened.state.account.balance).toBe(10000); // nothing realised yet
    expect(opened.state.account.nextTicket).toBe(1002);

    const ctx = makeCtx(makeBook({ EURUSD: 1.1011 }), 5_000);
    const closed = must(closePosition(opened.state, pos.ticket, ctx));
    expect(closed.state.positions).toHaveLength(0);
    const trade = closed.state.closed[0]!;
    expect(trade.closePrice).toBe(1.1011); // BUY closes at Bid
    expect(trade.profit).toBe(100); // (1.1011 - 1.1001) * 100000
    expect(trade.net).toBe(93); // - $7 commission
    expect(trade.reason).toBe('MANUAL');
    expect(closed.state.account.balance).toBe(10093);
    const tx = closed.state.transactions[closed.state.transactions.length - 1]!;
    expect(tx.type).toBe('TRADE');
    expect(tx.amount).toBe(93);
    expect(tx.balanceAfter).toBe(10093);
    expect(closed.changes.positionsDelete).toEqual([1001]);
    expect(closed.changes.closedAdd).toHaveLength(1);
  });
  it('SELL profits when price falls and closes at the Ask', () => {
    const ctxOpen = makeCtx(makeBook({ EURUSD: 1.1 }));
    const opened = must(openMarketOrder(freshState({ commissionPerLot: 0 }), { symbol: 'EURUSD', side: 'SELL', lots: 2 }, ctxOpen));
    const ctxClose = makeCtx(makeBook({ EURUSD: 1.0949 }), 9);
    const closed = must(closePosition(opened.state, 1001, ctxClose));
    // sold at bid 1.1000, bought back at ask 1.0950 => 50 pips * $20
    expect(closed.state.closed[0]!.closePrice).toBe(1.095);
    expect(closed.state.account.balance).toBe(11000);
  });
  it('rounds money and reports unknown tickets', () => {
    const r = closePosition(freshState(), 4242, makeCtx(makeBook()));
    expect(!r.ok && r.error.code).toBe('POSITION_NOT_FOUND');
  });
  it('modifies stop loss and take profit with validation', () => {
    const opened = openBuy(freshState(), 0.1, 1.1);
    const ctx = makeCtx(makeBook({ EURUSD: 1.1 }));
    const good = must(modifyPosition(opened.state, 1001, { sl: 1.095, tp: 1.11 }, ctx));
    expect(good.state.positions[0]!.sl).toBe(1.095);
    expect(good.state.positions[0]!.tp).toBe(1.11);
    const bad = modifyPosition(opened.state, 1001, { sl: 1.105, tp: null }, ctx);
    expect(!bad.ok && bad.error.code).toBe('SL_MUST_BE_BELOW');
    const cleared = must(modifyPosition(good.state, 1001, { sl: null, tp: null }, ctx));
    expect(cleared.state.positions[0]!.sl).toBeNull();
  });
  it('closes all / only profitable / only losing positions', () => {
    let s = freshState({ commissionPerLot: 0 });
    s = openBuy(s, 0.1, 1.1).state;
    const ctxSell = makeCtx(makeBook({ GBPUSD: 1.25 }));
    s = must(openMarketOrder(s, { symbol: 'GBPUSD', side: 'SELL', lots: 0.1 }, ctxSell)).state;
    // EURUSD rises (BUY wins), GBPUSD rises (SELL loses)
    const ctx = makeCtx(makeBook({ EURUSD: 1.11, GBPUSD: 1.26 }), 99);
    expect(closeAllPositions(s, ctx, 'profit').state.positions).toHaveLength(1);
    expect(closeAllPositions(s, ctx, 'loss').state.positions).toHaveLength(1);
    expect(closeAllPositions(s, ctx, 'all').state.positions).toHaveLength(0);
  });
});

describe('stop loss and take profit execution', () => {
  it('BUY stop loss triggers on the Bid and closes at the SL price', () => {
    const opened = openBuy(freshState(), 0.1, 1.1, { sl: 1.099, tp: 1.103 });
    expect(opened.state.positions[0]!.sl).toBe(1.099);
    // bid still above SL: nothing happens
    const quiet = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.0995 })));
    expect(quiet.events).toHaveLength(0);
    // bid touches SL
    const hit = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.0989 }), 42));
    expect(hit.state.positions).toHaveLength(0);
    const t = hit.state.closed[0]!;
    expect(t.reason).toBe('SL');
    expect(t.closePrice).toBe(1.099);
    expect(t.profit).toBe(-11); // (1.0990 - 1.1001) * 10,000
    expect(t.net).toBe(-11.7); // commission 0.70
    expect(hit.state.account.balance).toBe(9988.3);
  });
  it('BUY take profit triggers on the Bid', () => {
    const opened = openBuy(freshState(), 0.1, 1.1, { sl: 1.099, tp: 1.103 });
    const hit = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.1031 })));
    const t = hit.state.closed[0]!;
    expect(t.reason).toBe('TP');
    expect(t.closePrice).toBe(1.103);
    expect(t.profit).toBe(29);
    expect(hit.state.account.balance).toBeCloseTo(10000 + 29 - 0.7, 9);
  });
  it('SELL positions are checked against the Ask', () => {
    const ctx0 = makeCtx(makeBook({ EURUSD: 1.1 }));
    const opened = must(
      openMarketOrder(freshState({ commissionPerLot: 0 }), { symbol: 'EURUSD', side: 'SELL', lots: 1, sl: 1.102, tp: 1.098 }, ctx0),
    );
    // bid below SL but ask = bid + 1 pip: ask 1.1019 -> not yet
    const near = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.1018 })));
    expect(near.events).toHaveLength(0);
    const sl = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.1019 })));
    expect(sl.state.closed[0]!.reason).toBe('SL');
    expect(sl.state.closed[0]!.closePrice).toBe(1.102);
    expect(sl.state.account.balance).toBe(10000 - 200);
    const tp = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.0969 })));
    expect(tp.state.closed[0]!.reason).toBe('TP');
    expect(tp.state.account.balance).toBe(10000 + 200);
  });
  it('stop loss wins when both levels are crossed in the same update', () => {
    const pos = { side: 'BUY', sl: 1.1, tp: 1.099 } as Pick<Position, 'side' | 'sl' | 'tp'>;
    expect(slTpTrigger(pos, quote('EURUSD', 1.0995))).toBe('SL');
  });
});

describe('pending orders', () => {
  const place = (kind: 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP', price: number, extra = {}) =>
    must(placePendingOrder(freshState({ commissionPerLot: 0 }), { symbol: 'EURUSD', kind, lots: 0.1, price, ...extra }, makeCtx(makeBook())));

  it('trigger conditions use the correct side of the market', () => {
    const q = quote('EURUSD', 1.1, 1); // bid 1.1000 ask 1.1001
    expect(pendingTriggered('BUY_LIMIT', 1.1001, q)).toBe(true);
    expect(pendingTriggered('BUY_LIMIT', 1.1, q)).toBe(false);
    expect(pendingTriggered('BUY_STOP', 1.1001, q)).toBe(true);
    expect(pendingTriggered('BUY_STOP', 1.1002, q)).toBe(false);
    expect(pendingTriggered('SELL_LIMIT', 1.1, q)).toBe(true);
    expect(pendingTriggered('SELL_LIMIT', 1.1001, q)).toBe(false);
    expect(pendingTriggered('SELL_STOP', 1.1, q)).toBe(true);
    expect(pendingTriggered('SELL_STOP', 1.0999, q)).toBe(false);
  });
  it('validates entry prices relative to the market', () => {
    const q = quote('EURUSD', 1.1, 1);
    expect(validatePendingPrice('BUY_LIMIT', 1.095, q, EURUSD, 1).ok).toBe(true);
    expect(validatePendingPrice('BUY_LIMIT', 1.105, q, EURUSD, 1).ok).toBe(false);
    expect(validatePendingPrice('BUY_STOP', 1.105, q, EURUSD, 1).ok).toBe(true);
    expect(validatePendingPrice('BUY_STOP', 1.095, q, EURUSD, 1).ok).toBe(false);
    expect(validatePendingPrice('SELL_LIMIT', 1.105, q, EURUSD, 1).ok).toBe(true);
    expect(validatePendingPrice('SELL_LIMIT', 1.095, q, EURUSD, 1).ok).toBe(false);
    expect(validatePendingPrice('SELL_STOP', 1.095, q, EURUSD, 1).ok).toBe(true);
    expect(validatePendingPrice('SELL_STOP', 1.105, q, EURUSD, 1).ok).toBe(false);
    expect(validatePendingPrice('BUY_LIMIT', NaN, q, EURUSD, 1).ok).toBe(false);
  });
  it('rejects wrong-side pending orders when placing', () => {
    const r = placePendingOrder(freshState(), { symbol: 'EURUSD', kind: 'BUY_LIMIT', lots: 0.1, price: 1.11 }, makeCtx(makeBook()));
    expect(!r.ok && r.error.code).toBe('PRICE_MUST_BE_BELOW');
  });
  it('BUY LIMIT activates when the Ask falls to the price and opens at that price', () => {
    const placed = place('BUY_LIMIT', 1.095);
    expect(placed.state.orders[0]!.status).toBe('PENDING');
    expect(placed.state.positions).toHaveLength(0);
    expect(processQuotes(placed.state, makeCtx(makeBook({ EURUSD: 1.097 }))).events).toHaveLength(0);
    const filled = processQuotes(placed.state, makeCtx(makeBook({ EURUSD: 1.0948 }), 77));
    expect(filled.state.positions).toHaveLength(1);
    expect(filled.state.positions[0]!.openPrice).toBe(1.095);
    expect(filled.state.positions[0]!.side).toBe('BUY');
    expect(filled.state.positions[0]!.ticket).toBe(placed.state.orders[0]!.ticket);
    expect(filled.state.orders[0]!.status).toBe('FILLED');
    expect(filled.events.some((e) => e.type === 'ORDER_FILLED')).toBe(true);
  });
  it('SELL LIMIT, BUY STOP and SELL STOP activate on the right side', () => {
    const sl = processQuotes(place('SELL_LIMIT', 1.105).state, makeCtx(makeBook({ EURUSD: 1.105 })));
    expect(sl.state.positions[0]!.side).toBe('SELL');
    expect(sl.state.positions[0]!.openPrice).toBe(1.105);
    const bs = processQuotes(place('BUY_STOP', 1.105).state, makeCtx(makeBook({ EURUSD: 1.105 })));
    expect(bs.state.positions[0]!.side).toBe('BUY');
    expect(bs.state.positions[0]!.openPrice).toBe(1.105);
    const ss = processQuotes(place('SELL_STOP', 1.095).state, makeCtx(makeBook({ EURUSD: 1.0949 })));
    expect(ss.state.positions[0]!.side).toBe('SELL');
    expect(ss.state.positions[0]!.openPrice).toBe(1.095);
  });
  it('keeps SL/TP of the order on the new position', () => {
    const placed = place('BUY_LIMIT', 1.095, { sl: 1.09, tp: 1.11 });
    const filled = processQuotes(placed.state, makeCtx(makeBook({ EURUSD: 1.0948 })));
    expect(filled.state.positions[0]!.sl).toBe(1.09);
    expect(filled.state.positions[0]!.tp).toBe(1.11);
  });
  it('rejects a triggered order when margin is insufficient', () => {
    const placed = must(
      placePendingOrder(freshState(), { symbol: 'EURUSD', kind: 'BUY_LIMIT', lots: 50, price: 1.095 }, makeCtx(makeBook())),
    );
    const out = processQuotes(placed.state, makeCtx(makeBook({ EURUSD: 1.0948 })));
    expect(out.state.positions).toHaveLength(0);
    expect(out.state.orders[0]!.status).toBe('REJECTED');
    expect(out.state.orders[0]!.note).toBe('INSUFFICIENT_MARGIN');
  });
  it('cancels and modifies pending orders', () => {
    const placed = place('BUY_LIMIT', 1.095);
    const ctx = makeCtx(makeBook());
    const mod = must(modifyPendingOrder(placed.state, placed.state.orders[0]!.ticket, { price: 1.094, sl: 1.09, tp: null }, ctx));
    expect(mod.state.orders[0]!.price).toBe(1.094);
    expect(modifyPendingOrder(placed.state, placed.state.orders[0]!.ticket, { price: 1.2, sl: null, tp: null }, ctx).ok).toBe(false);
    const cancelled = must(cancelOrder(placed.state, placed.state.orders[0]!.ticket, ctx));
    expect(cancelled.state.orders[0]!.status).toBe('CANCELLED');
    // a cancelled order never triggers
    const after = processQuotes(cancelled.state, makeCtx(makeBook({ EURUSD: 1.09 })));
    expect(after.state.positions).toHaveLength(0);
    expect(cancelOrder(cancelled.state, placed.state.orders[0]!.ticket, ctx).ok).toBe(false);
    expect(!cancelOrder(placed.state, 999, ctx).ok).toBe(true);
  });
});

describe('stop-out, rollover and balance operations', () => {
  it('closes the worst position when margin level falls below the stop-out level', () => {
    const opened = openBuy(freshState(), 9, 1.1); // margin ~ $9,900 of $10,000
    const safe = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.0995 })));
    expect(safe.state.positions).toHaveLength(1);
    const crash = processQuotes(opened.state, makeCtx(makeBook({ EURUSD: 1.094 })));
    expect(crash.state.positions).toHaveLength(0);
    expect(crash.state.closed[0]!.reason).toBe('STOP_OUT');
    expect(crash.state.account.balance).toBeLessThan(5000);
  });
  it('applies swap at rollover (triple on Wednesday)', () => {
    const opened = openBuy(freshState(), 1, 1.1);
    const ctx = makeCtx(makeBook());
    const one = applyRollover(opened.state, ctx, 1);
    // EURUSD long swap -0.65 pips * $10 = -$6.50
    expect(one.state.positions[0]!.swap).toBe(-6.5);
    const three = applyRollover(one.state, ctx, 3);
    expect(three.state.positions[0]!.swap).toBe(-26);
    const closed = must(closePosition(three.state, 1001, makeCtx(makeBook({ EURUSD: 1.1001 }))));
    expect(closed.state.closed[0]!.net).toBe(-7 - 26 + 0);
  });
  it('deposits and withdrawals update the balance and are validated', () => {
    const ctx = makeCtx(makeBook());
    const dep = must(adjustBalance(freshState(), 500, ctx));
    expect(dep.state.account.balance).toBe(10500);
    expect(dep.state.transactions[dep.state.transactions.length - 1]!.type).toBe('DEPOSIT');
    const wd = must(adjustBalance(dep.state, -200.555, ctx));
    expect(wd.state.account.balance).toBe(10299.44);
    expect(adjustBalance(freshState(), 0, ctx).ok).toBe(false);
    expect(adjustBalance(freshState(), NaN, ctx).ok).toBe(false);
    expect(adjustBalance(freshState(), -20000, ctx).ok).toBe(false);
  });
  it('changes leverage only when existing positions remain covered', () => {
    const opened = openBuy(freshState(), 5, 1.1); // ~$5.5k margin at 1:100
    const ctx = makeCtx(makeBook());
    expect(changeLeverage(opened.state, 500, ctx).ok).toBe(true);
    expect(changeLeverage(opened.state, 10, ctx).ok).toBe(false);
    expect(changeLeverage(opened.state, 0, ctx).ok).toBe(false);
  });
  it('supports non-USD accounts', () => {
    const eurAcc = freshState({ currency: 'EUR', commissionPerLot: 0 });
    const ctx = makeCtx(makeBook());
    const opened = must(openMarketOrder(eurAcc, { symbol: 'EURUSD', side: 'BUY', lots: 1 }, ctx));
    const closed = must(closePosition(opened.state, 1001, makeCtx(makeBook({ EURUSD: 1.1011 }))));
    // +100 USD converted to EUR at the closing mid price (1.10115)
    expect(closed.state.account.balance).toBeCloseTo(10000 + 100 / 1.10115, 1);
  });
});

describe('statistics', () => {
  const trade = (ticket: number, net: number, closeTime: number, side: 'BUY' | 'SELL' = 'BUY'): ClosedTrade => ({
    accountId: 'a', ticket, symbol: 'EURUSD', side, lots: 1, openPrice: 1, closePrice: 1,
    openTime: closeTime - 60_000, closeTime, sl: null, tp: null, profit: net, swap: 0, commission: 0, net, reason: 'MANUAL',
  });
  it('computes win rate, profit factor and drawdown', () => {
    const s = computeStatistics([trade(1, 100, 1000), trade(2, -50, 2000, 'SELL'), trade(3, 30, 3000)], 10000);
    expect(s.totalTrades).toBe(3);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(1);
    expect(s.winRate).toBeCloseTo(66.6667, 3);
    expect(s.netProfit).toBe(80);
    expect(s.profitFactor).toBeCloseTo(2.6, 9);
    expect(s.avgWin).toBe(65);
    expect(s.avgLoss).toBe(-50);
    expect(s.maxDrawdown).toBe(50);
    expect(s.maxDrawdownPct).toBeCloseTo((50 / 10100) * 100, 6);
    expect(s.curve.map((p) => p.balance)).toEqual([10100, 10050, 10080]);
    expect(s.longTrades).toBe(2);
    expect(s.shortTrades).toBe(1);
  });
  it('handles an empty history', () => {
    const s = computeStatistics([], 10000);
    expect(s.totalTrades).toBe(0);
    expect(s.winRate).toBe(0);
    expect(s.profitFactor).toBeNull();
  });
});
