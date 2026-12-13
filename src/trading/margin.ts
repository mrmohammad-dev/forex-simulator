import type { Account, AccountMetrics, CurrencyCode, InstrumentSpec, Position, QuoteBook } from '../types';
import { getSpec } from '../engine/instruments';
import { convertAmount } from './conversion';
import { exitPrice } from './execution';
import { profitInAccountCurrency } from './pnl';
import { fail, ok, type Result } from '../utils/result';

/** Margin = notional (in base currency) / leverage, converted to the account currency. */
export function requiredMargin(
  spec: InstrumentSpec,
  lots: number,
  leverage: number,
  accountCurrency: CurrencyCode,
  quotes: QuoteBook,
): Result<number> {
  if (!(leverage > 0)) return fail('INVALID_LEVERAGE');
  const baseAmount = (lots * spec.contractSize) / leverage;
  const converted = convertAmount(baseAmount, spec.base, accountCurrency, quotes);
  return converted === null ? fail('NO_CONVERSION') : ok(converted);
}

export interface PositionValuation {
  gross: number; // price P/L in account currency
  net: number; // gross + swap + commission
  margin: number;
}

export function valuePosition(
  pos: Position,
  account: Pick<Account, 'currency' | 'leverage'>,
  quotes: QuoteBook,
): Result<PositionValuation> {
  const spec = getSpec(pos.symbol);
  if (!spec) return fail('UNKNOWN_SYMBOL');
  const quote = quotes[pos.symbol];
  if (!quote) return fail('NO_QUOTE');
  const gross = profitInAccountCurrency(
    spec, pos.side, pos.openPrice, exitPrice(pos.side, quote), pos.lots, account.currency, quotes,
  );
  if (!gross.ok) return gross;
  const margin = requiredMargin(spec, pos.lots, account.leverage, account.currency, quotes);
  if (!margin.ok) return margin;
  return ok({ gross: gross.value, net: gross.value + pos.swap + pos.commission, margin: margin.value });
}

export function calcAccountMetrics(
  account: Pick<Account, 'balance' | 'currency' | 'leverage'>,
  positions: Position[],
  quotes: QuoteBook,
): Result<AccountMetrics> {
  let gross = 0;
  let swap = 0;
  let commission = 0;
  let used = 0;
  for (const p of positions) {
    const v = valuePosition(p, account, quotes);
    if (!v.ok) return v;
    gross += v.value.gross;
    swap += p.swap;
    commission += p.commission;
    used += v.value.margin;
  }
  const floating = gross + swap + commission;
  const equity = account.balance + floating;
  return ok({
    balance: account.balance,
    equity,
    usedMargin: used,
    freeMargin: equity - used,
    marginLevel: used > 0 ? (equity / used) * 100 : null,
    floatingPnl: floating,
    floatingGross: gross,
    floatingSwap: swap,
    floatingCommission: commission,
  });
}
