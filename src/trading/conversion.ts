import type { CurrencyCode, QuoteBook } from '../types';
import { SPECS } from '../engine/instruments';

function mid(q: { bid: number; ask: number }): number {
  return (q.bid + q.ask) / 2;
}

/**
 * Exchange rate to convert 1 unit of `from` into `to`, using the simulated mid prices.
 * Uses the direct pair, its inverse, or the shortest chain through other available pairs.
 * Returns null when no valid path exists (callers must reject the calculation).
 */
export function getConversionRate(from: CurrencyCode, to: CurrencyCode, quotes: QuoteBook): number | null {
  if (from === to) return 1;

  // Build the graph of currencies from the pairs that currently have a valid quote.
  const edges = new Map<string, { to: string; rate: number }[]>();
  const add = (a: string, b: string, rate: number) => {
    const list = edges.get(a);
    if (list) list.push({ to: b, rate });
    else edges.set(a, [{ to: b, rate }]);
  };
  for (const [symbol, q] of Object.entries(quotes)) {
    const spec = SPECS[symbol];
    if (!spec || !q) continue;
    const m = mid(q);
    if (!Number.isFinite(m) || m <= 0) continue;
    add(spec.base, spec.quote, m); // 1 base = m quote
    add(spec.quote, spec.base, 1 / m);
  }

  // Breadth-first search: fewest conversions first.
  const queue: { ccy: string; rate: number }[] = [{ ccy: from, rate: 1 }];
  const seen = new Set<string>([from]);
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) break;
    for (const e of edges.get(cur.ccy) ?? []) {
      if (seen.has(e.to)) continue;
      const rate = cur.rate * e.rate;
      if (e.to === to) return rate;
      seen.add(e.to);
      queue.push({ ccy: e.to, rate });
    }
  }
  return null;
}

export function convertAmount(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  quotes: QuoteBook,
): number | null {
  const rate = getConversionRate(from, to, quotes);
  return rate === null ? null : amount * rate;
}
