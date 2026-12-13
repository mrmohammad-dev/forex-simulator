/** Shared domain types. Pure data, no behaviour. */

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'CAD', 'AUD', 'NZD'] as const;
export type CurrencyCode = (typeof CURRENCIES)[number];

export const TIMEFRAMES = [
  { id: 'M1', seconds: 60 },
  { id: 'M5', seconds: 300 },
  { id: 'M15', seconds: 900 },
  { id: 'M30', seconds: 1800 },
  { id: 'H1', seconds: 3600 },
  { id: 'H4', seconds: 14400 },
  { id: 'D1', seconds: 86400 },
  { id: 'W1', seconds: 604800 },
] as const;
export type TimeframeId = (typeof TIMEFRAMES)[number]['id'];

export function timeframeSeconds(id: TimeframeId): number {
  const tf = TIMEFRAMES.find((t) => t.id === id);
  return tf ? tf.seconds : 60;
}

export interface InstrumentSpec {
  symbol: string; // "EURUSD"
  display: string; // "EUR/USD"
  base: CurrencyCode;
  quote: CurrencyCode;
  kind: 'major' | 'cross';
  digits: number; // price decimals (5, or 3 for JPY pairs)
  pipSize: number; // 0.0001, or 0.01 for JPY pairs
  contractSize: number; // units of base currency per 1.00 lot
  defaultSpreadPips: number;
  dailyVolPct: number; // typical daily volatility in percent (informational for crosses)
  startPrice: number; // anchor price of the synthetic market
  swapLongPips: number; // synthetic swap, pips per lot per day
  swapShortPips: number;
}

export interface Quote {
  bid: number;
  ask: number;
  time: number; // simulated time, ms since epoch (UTC)
}
export type QuoteBook = Record<string, Quote>;

export interface Candle {
  time: number; // bucket start, seconds since epoch (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
}

export type Side = 'BUY' | 'SELL';
export type PendingKind = 'BUY_LIMIT' | 'SELL_LIMIT' | 'BUY_STOP' | 'SELL_STOP';
export type OrderKind = 'MARKET' | PendingKind;
export type CloseReason = 'MANUAL' | 'SL' | 'TP' | 'STOP_OUT';
export type OrderStatus = 'PENDING' | 'FILLED' | 'CANCELLED' | 'REJECTED';

export interface Account {
  id: string;
  name: string;
  currency: CurrencyCode;
  initialBalance: number;
  balance: number; // realized balance (closed trades + deposits)
  leverage: number; // 100 means 1:100
  commissionPerLot: number; // round-turn commission per 1.00 lot, in account currency
  stopOutLevel: number; // margin level in %, positions are closed below it
  createdAt: number; // real time, ms
  nextTicket: number;
}

export interface Position {
  accountId: string;
  ticket: number;
  symbol: string;
  side: Side;
  lots: number;
  openPrice: number;
  openTime: number; // sim ms
  sl: number | null;
  tp: number | null;
  swap: number; // accumulated, account currency (usually negative)
  commission: number; // negative or zero, account currency (round turn, settled at close)
  fromOrder?: PendingKind;
}

export interface PendingOrder {
  accountId: string;
  ticket: number;
  symbol: string;
  kind: PendingKind;
  lots: number;
  price: number;
  sl: number | null;
  tp: number | null;
  createdTime: number; // sim ms
  status: OrderStatus;
  closedTime?: number; // sim ms (filled / cancelled / rejected)
  note?: string; // reason when rejected
}

export interface ClosedTrade {
  accountId: string;
  ticket: number;
  symbol: string;
  side: Side;
  lots: number;
  openPrice: number;
  closePrice: number;
  openTime: number;
  closeTime: number;
  sl: number | null;
  tp: number | null;
  profit: number; // gross price P/L in account currency
  swap: number;
  commission: number;
  net: number; // profit + swap + commission (the balance change)
  reason: CloseReason;
}

export type TransactionType = 'INITIAL' | 'DEPOSIT' | 'WITHDRAWAL' | 'TRADE' | 'RESET';
export interface Transaction {
  id?: number;
  accountId: string;
  time: number; // sim ms
  type: TransactionType;
  amount: number; // signed
  balanceAfter: number;
  ticket?: number;
  note?: string;
}

export interface Watchlist {
  id: string;
  name: string;
  symbols: string[];
}

export type Language = 'en' | 'fa';

export interface LotLimits {
  min: number;
  max: number;
  step: number;
}

export interface Preferences {
  language: Language;
  activeAccountId: string;
  selectedSymbol: string;
  timeframe: TimeframeId;
  speed: number; // simulated seconds per real second
  paused: boolean;
  volatilityMultiplier: number;
  dynamicSpread: boolean;
  spreads: Record<string, number>; // per-symbol spread overrides, in pips
  lotLimits: LotLimits;
  minStopPips: number;
  showBidAsk: boolean;
  showPositionLines: boolean;
}

export interface IndicatorSettings {
  sma: { enabled: boolean; period: number };
  ema: { enabled: boolean; period: number };
  bb: { enabled: boolean; period: number; mult: number };
  rsi: { enabled: boolean; period: number };
  macd: { enabled: boolean; fast: number; slow: number; signal: number };
}

export interface AccountMetrics {
  balance: number;
  equity: number;
  usedMargin: number;
  freeMargin: number;
  marginLevel: number | null; // percent, null when no margin is used
  floatingPnl: number; // net of swap and commission
  floatingGross: number;
  floatingSwap: number;
  floatingCommission: number;
}
