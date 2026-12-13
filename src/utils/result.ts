/** Small Result type used by the trading code instead of throwing. */

export type TradeErrorCode =
  | 'LOTS_INVALID'
  | 'LOTS_BELOW_MIN'
  | 'LOTS_ABOVE_MAX'
  | 'LOTS_STEP'
  | 'UNKNOWN_SYMBOL'
  | 'NO_QUOTE'
  | 'NO_CONVERSION'
  | 'INSUFFICIENT_MARGIN'
  | 'INVALID_PRICE'
  | 'SL_MUST_BE_BELOW'
  | 'SL_MUST_BE_ABOVE'
  | 'TP_MUST_BE_ABOVE'
  | 'TP_MUST_BE_BELOW'
  | 'PRICE_MUST_BE_BELOW'
  | 'PRICE_MUST_BE_ABOVE'
  | 'POSITION_NOT_FOUND'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_PENDING'
  | 'INVALID_AMOUNT'
  | 'INVALID_LEVERAGE'
  | 'WITHDRAW_TOO_LARGE'
  | 'LEVERAGE_TOO_LOW'
  | 'HAS_OPEN_TRADES'
  | 'NO_STORAGE'
  | 'INVALID_NAME'
  | 'ACCOUNT_NOT_FOUND';

export interface TradeError {
  code: TradeErrorCode;
  params?: Record<string, string | number>;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: TradeError };

export function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

export function fail<T = never>(code: TradeErrorCode, params?: Record<string, string | number>): Result<T> {
  return params ? { ok: false, error: { code, params } } : { ok: false, error: { code } };
}
