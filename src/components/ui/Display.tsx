import { useRef, type ReactNode } from 'react';
import type { CurrencyCode } from '../../types';
import { formatMoney, splitPrice } from '../../utils/format';

export function Pnl({ value, currency, className = '' }: { value: number; currency: CurrencyCode; className?: string }) {
  const tone = Math.round(value * 100) / 100 > 0 ? 'text-up' : Math.round(value * 100) / 100 < 0 ? 'text-down' : 'text-muted';
  return <span className={`num ${tone} ${className}`}>{formatMoney(value, currency, { sign: true })}</span>;
}

export function Change({ value, digits = 2, suffix = '%' }: { value: number | null; digits?: number; suffix?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className="num text-muted">—</span>;
  const tone = value > 0 ? 'text-up' : value < 0 ? 'text-down' : 'text-muted';
  return (
    <span className={`num ${tone}`}>
      {value > 0 ? '+' : ''}
      {value.toFixed(digits)}
      {suffix}
    </span>
  );
}

/**
 * FX "big figure" price: 1.08 [52] ³ — the pips pair is emphasised and the fractional pip is
 * small, the way dealers read quotes. Optionally flashes on every change.
 */
export function PriceText({
  price,
  digits,
  size = 'md',
  flash = false,
  tone,
}: {
  price: number;
  digits: number;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  flash?: boolean;
  tone?: string;
}) {
  const prev = useRef(price);
  const dir = price > prev.current ? 'up' : price < prev.current ? 'down' : null;
  const flashRef = useRef<'up' | 'down' | null>(null);
  if (price !== prev.current) {
    flashRef.current = dir;
    prev.current = price;
  }
  const [pre, pips, frac] = splitPrice(price, digits);
  const big = size === 'xl' ? 'text-[28px]' : size === 'lg' ? 'text-xl' : size === 'md' ? 'text-[15px]' : 'text-[13px]';
  const small = size === 'xl' ? 'text-base' : size === 'lg' ? 'text-sm' : 'text-[10px]';
  const f = flash && flashRef.current ? (flashRef.current === 'up' ? 'fx-flash-up' : 'fx-flash-down') : '';
  return (
    <span key={flash ? price : 'static'} className={`num inline-flex items-baseline rounded px-0.5 font-medium leading-none ${f} ${tone ?? ''}`}>
      <span className={`${big} ${tone ? '' : 'text-ink/70'}`}>{pre}</span>
      <span className={`${big} font-bold ${tone ? '' : 'text-ink'}`}>{pips}</span>
      <span className={`${small} ms-px self-start font-semibold ${tone ? '' : 'text-ink/80'}`}>{frac}</span>
    </span>
  );
}

export function Badge({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'up' | 'down' | 'warn' | 'accent'; className?: string }) {
  const cls = {
    neutral: 'bg-raised-2 text-muted',
    up: 'bg-up/15 text-up',
    down: 'bg-down/15 text-down',
    warn: 'bg-warn/15 text-warn',
    accent: 'bg-accent/15 text-accent',
  }[tone];
  return <span className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold leading-none ${cls} ${className}`}>{children}</span>;
}

export function SideBadge({ side, label }: { side: 'BUY' | 'SELL'; label: string }) {
  return <Badge tone={side === 'BUY' ? 'accent' : 'down'}>{label}</Badge>;
}

export function Panel({
  title,
  right,
  children,
  className = '',
  bodyClassName = '',
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`rounded-lg border border-line bg-panel ${className}`}>
      {title || right ? (
        <header className="flex min-h-10 items-center justify-between gap-2 border-b px-3.5 py-2">
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
          {right}
        </header>
      ) : null}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function EmptyState({ icon, text, hint }: { icon?: ReactNode; text: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center text-muted">
      {icon ? <div className="text-faint">{icon}</div> : null}
      <p className="text-sm">{text}</p>
      {hint ? <p className="max-w-xs text-xs text-faint">{hint}</p> : null}
    </div>
  );
}

export function Stat({ label, value, tone, sub }: { label: string; value: ReactNode; tone?: string; sub?: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[11px] font-medium text-muted">{label}</div>
      <div className={`num mt-0.5 truncate text-[15px] font-semibold ${tone ?? 'text-ink'}`}>{value}</div>
      {sub ? <div className="mt-0.5 truncate text-[11px] text-faint">{sub}</div> : null}
    </div>
  );
}
