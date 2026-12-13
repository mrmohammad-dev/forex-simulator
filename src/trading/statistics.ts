import type { ClosedTrade } from '../types';

export interface Statistics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  winRate: number; // percent
  netProfit: number;
  grossProfit: number;
  grossLoss: number; // negative number
  profitFactor: number | null;
  avgWin: number;
  avgLoss: number; // negative number
  largestWin: number;
  largestLoss: number; // negative number
  expectancy: number;
  avgHoldMs: number;
  maxDrawdown: number; // absolute, positive number
  maxDrawdownPct: number;
  longTrades: number;
  shortTrades: number;
  longWinRate: number;
  shortWinRate: number;
  totalCommission: number;
  totalSwap: number;
  bySymbol: { symbol: string; trades: number; net: number }[];
  curve: { time: number; balance: number }[];
}

export function computeStatistics(closed: ClosedTrade[], initialBalance: number): Statistics {
  const trades = [...closed].sort((a, b) => a.closeTime - b.closeTime || a.ticket - b.ticket);
  let wins = 0;
  let losses = 0;
  let breakeven = 0;
  let grossProfit = 0;
  let grossLoss = 0;
  let largestWin = 0;
  let largestLoss = 0;
  let holdSum = 0;
  let longTrades = 0;
  let shortTrades = 0;
  let longWins = 0;
  let shortWins = 0;
  let commission = 0;
  let swap = 0;
  const sym = new Map<string, { trades: number; net: number }>();
  const curve: { time: number; balance: number }[] = [];

  let balance = initialBalance;
  let peak = initialBalance;
  let maxDd = 0;
  let maxDdPct = 0;

  for (const t of trades) {
    if (t.net > 0) {
      wins++;
      grossProfit += t.net;
      if (t.net > largestWin) largestWin = t.net;
    } else if (t.net < 0) {
      losses++;
      grossLoss += t.net;
      if (t.net < largestLoss) largestLoss = t.net;
    } else breakeven++;
    holdSum += Math.max(0, t.closeTime - t.openTime);
    commission += t.commission;
    swap += t.swap;
    if (t.side === 'BUY') {
      longTrades++;
      if (t.net > 0) longWins++;
    } else {
      shortTrades++;
      if (t.net > 0) shortWins++;
    }
    const s = sym.get(t.symbol) ?? { trades: 0, net: 0 };
    s.trades++;
    s.net += t.net;
    sym.set(t.symbol, s);

    balance += t.net;
    curve.push({ time: t.closeTime, balance });
    if (balance > peak) peak = balance;
    const dd = peak - balance;
    if (dd > maxDd) {
      maxDd = dd;
      maxDdPct = peak > 0 ? (dd / peak) * 100 : 0;
    }
  }

  const n = trades.length;
  const netProfit = grossProfit + grossLoss;
  return {
    totalTrades: n,
    wins,
    losses,
    breakeven,
    winRate: n > 0 ? (wins / n) * 100 : 0,
    netProfit,
    grossProfit,
    grossLoss,
    profitFactor: grossLoss < 0 ? grossProfit / -grossLoss : grossProfit > 0 ? null : null,
    avgWin: wins > 0 ? grossProfit / wins : 0,
    avgLoss: losses > 0 ? grossLoss / losses : 0,
    largestWin,
    largestLoss,
    expectancy: n > 0 ? netProfit / n : 0,
    avgHoldMs: n > 0 ? holdSum / n : 0,
    maxDrawdown: maxDd,
    maxDrawdownPct: maxDdPct,
    longTrades,
    shortTrades,
    longWinRate: longTrades > 0 ? (longWins / longTrades) * 100 : 0,
    shortWinRate: shortTrades > 0 ? (shortWins / shortTrades) * 100 : 0,
    totalCommission: commission,
    totalSwap: swap,
    bySymbol: [...sym.entries()].map(([symbol, v]) => ({ symbol, ...v })).sort((a, b) => b.net - a.net),
    curve,
  };
}
