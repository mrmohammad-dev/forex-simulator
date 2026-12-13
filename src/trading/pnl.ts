import type { CurrencyCode, InstrumentSpec, QuoteBook, Side } from '../types';
import { convertAmount } from './conversion';
import { fail, ok, type Result } from '../utils/result';

/** Profit in the *quote* currency of the pair for a price move. */
export function grossProfitQuote(
  side: Side,
  openPrice: number,
  closePrice: number,
  lots: number,
  contractSize: number,
): number {
  const diff = side === 'BUY' ? closePrice - openPrice : openPrice - closePrice;
  return diff * lots * contractSize;
}

/** Profit converted to the account currency (fails if no conversion path exists). */
export function profitInAccountCurrency(
  spec: InstrumentSpec,
  side: Side,
  openPrice: number,
  closePrice: number,
  lots: number,
  accountCurrency: CurrencyCode,
  quotes: QuoteBook,
): Result<number> {
  const quoteProfit = grossProfitQuote(side, openPrice, closePrice, lots, spec.contractSize);
  const converted = convertAmount(quoteProfit, spec.quote, accountCurrency, quotes);
  return converted === null ? fail('NO_CONVERSION') : ok(converted);
}

/** Value of a one-pip move for `lots`, in the account currency. */
export function pipValue(
  spec: InstrumentSpec,
  lots: number,
  accountCurrency: CurrencyCode,
  quotes: QuoteBook,
): Result<number> {
  const inQuote = spec.pipSize * spec.contractSize * lots;
  const converted = convertAmount(inQuote, spec.quote, accountCurrency, quotes);
  return converted === null ? fail('NO_CONVERSION') : ok(converted);
}
