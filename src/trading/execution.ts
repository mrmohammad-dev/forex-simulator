import type { OrderKind, PendingKind, Position, Quote, Side } from '../types';

/** BUY opens at the Ask, SELL opens at the Bid. */
export function entryPrice(side: Side, quote: Quote): number {
  return side === 'BUY' ? quote.ask : quote.bid;
}

/** BUY closes at the Bid, SELL closes at the Ask. */
export function exitPrice(side: Side, quote: Quote): number {
  return side === 'BUY' ? quote.bid : quote.ask;
}

export function sideOfKind(kind: OrderKind, marketSide?: Side): Side {
  if (kind === 'MARKET') return marketSide ?? 'BUY';
  return kind.startsWith('BUY') ? 'BUY' : 'SELL';
}

/** Has the market reached the entry price of a pending order? */
export function pendingTriggered(kind: PendingKind, entry: number, quote: Quote): boolean {
  switch (kind) {
    case 'BUY_LIMIT':
      return quote.ask <= entry;
    case 'BUY_STOP':
      return quote.ask >= entry;
    case 'SELL_LIMIT':
      return quote.bid >= entry;
    case 'SELL_STOP':
      return quote.bid <= entry;
  }
}

/**
 * Stop-loss / take-profit check on the *closing* side of the market:
 * BUY positions are evaluated against the Bid, SELL positions against the Ask.
 * Stop loss wins if both levels are touched in the same update (conservative).
 */
export function slTpTrigger(pos: Pick<Position, 'side' | 'sl' | 'tp'>, quote: Quote): 'SL' | 'TP' | null {
  if (pos.side === 'BUY') {
    if (pos.sl !== null && quote.bid <= pos.sl) return 'SL';
    if (pos.tp !== null && quote.bid >= pos.tp) return 'TP';
  } else {
    if (pos.sl !== null && quote.ask >= pos.sl) return 'SL';
    if (pos.tp !== null && quote.ask <= pos.tp) return 'TP';
  }
  return null;
}
