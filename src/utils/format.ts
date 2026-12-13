import type { CurrencyCode } from '../types';
import { roundTo } from './math';

const nfCache = new Map<number, Intl.NumberFormat>();
function nf(decimals: number): Intl.NumberFormat {
  let f = nfCache.get(decimals);
  if (!f) {
    f = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    nfCache.set(decimals, f);
  }
  return f;
}

export function formatPrice(price: number | null | undefined, digits: number): string {
  return price === null || price === undefined || !Number.isFinite(price) ? '—' : price.toFixed(digits);
}

export function formatNumber(value: number, decimals = 2): string {
  return Number.isFinite(value) ? nf(decimals).format(value) : '—';
}

export const CURRENCY_SYMBOL: Record<CurrencyCode, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  CHF: 'CHF ',
  CAD: 'C$',
  AUD: 'A$',
  NZD: 'NZ$',
};

export function moneyDecimals(currency: CurrencyCode): number {
  return currency === 'JPY' ? 0 : 2;
}

export function roundMoney(value: number, currency: CurrencyCode): number {
  return roundTo(value, moneyDecimals(currency));
}

export function formatMoney(value: number, currency: CurrencyCode, opts: { sign?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = roundMoney(value, currency);
  const body = `${CURRENCY_SYMBOL[currency]}${nf(moneyDecimals(currency)).format(Math.abs(rounded))}`;
  if (rounded < 0) return `-${body}`;
  return opts.sign && rounded > 0 ? `+${body}` : body;
}

export function formatLots(lots: number): string {
  return lots.toFixed(2);
}

export function formatPips(pips: number | null | undefined): string {
  return pips === null || pips === undefined || !Number.isFinite(pips) ? '—' : pips.toFixed(1);
}

export function formatPercent(value: number | null | undefined, decimals = 2, sign = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const s = value.toFixed(decimals);
  return `${sign && value > 0 ? '+' : ''}${s}%`;
}

/** "2026-12-10 14:03:09" (UTC). */
export function formatSimTime(ms: number, withSeconds = true): string {
  if (!Number.isFinite(ms)) return '—';
  const iso = new Date(ms).toISOString();
  return `${iso.slice(0, 10)} ${withSeconds ? iso.slice(11, 19) : iso.slice(11, 16)}`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

/** Splits a price into [prefix, pips, fractional pip] for the "big figure" display. */
export function splitPrice(price: number, digits: number): [string, string, string] {
  const s = price.toFixed(digits);
  if (s.length < 4) return [s, '', ''];
  return [s.slice(0, -3), s.slice(-3, -1), s.slice(-1)];
}
