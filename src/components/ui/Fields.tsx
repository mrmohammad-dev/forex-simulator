import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { parseNumber, formatInput } from '../../utils/parse';
import { Minus, Plus } from './icons';

const INPUT =
  'rounded-md border border-line bg-raised px-3 outline-none transition-colors placeholder:text-faint focus:border-accent disabled:opacity-50';

// Tailwind does not merge conflicting utilities, so default height / width / font size are only
// added when the caller did not pass its own.
const DEFAULTS: [RegExp, string][] = [
  [/(^|\s)h-/, 'h-9'],
  [/(^|\s)(w|min-w|max-w)-/, 'w-full'],
  [/(^|\s)text-(xs|sm|base|lg|\[)/, 'text-sm'],
];
function inputClass(className: string): string {
  const extra = DEFAULTS.filter(([re]) => !re.test(className)).map(([, c]) => c);
  return `${INPUT} ${extra.join(' ')} ${className}`;
}

export function TextInput({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={inputClass(className)} {...rest} />;
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={inputClass(`cursor-pointer appearance-none pe-8 ${className}`)} {...rest}>
      {children}
    </select>
  );
}

interface NumProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  ariaLabel?: string;
  id?: string;
}

/** Text field with a decimal keyboard; keeps the raw string so users can type "1." freely. */
export function NumInput({ value, onChange, placeholder, className = '', disabled, ariaLabel, id }: NumProps) {
  return (
    <input
      id={id}
      className={inputClass(`num ${className}`)}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      placeholder={placeholder}
      disabled={disabled}
      aria-label={ariaLabel}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

interface StepperProps {
  value: string;
  onChange: (v: string) => void;
  step: number;
  decimals: number;
  min?: number;
  /** Used as the starting point when the field is empty. */
  fallback?: number;
  placeholder?: string;
  ariaLabel?: string;
}

export function Stepper({ value, onChange, step, decimals, min = 0, fallback = 0, placeholder, ariaLabel }: StepperProps) {
  const bump = (dir: 1 | -1) => {
    const cur = parseNumber(value) ?? fallback;
    const next = Math.max(min, cur + dir * step);
    onChange(formatInput(next, decimals));
  };
  const btn =
    'flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-line bg-raised text-muted transition-colors hover:bg-raised-2 hover:text-ink active:scale-95';
  return (
    <div className="flex items-center gap-1.5">
      <button type="button" className={btn} onClick={() => bump(-1)} aria-label="−">
        <Minus size={14} />
      </button>
      <NumInput value={value} onChange={onChange} placeholder={placeholder} ariaLabel={ariaLabel} className="text-center" />
      <button type="button" className={btn} onClick={() => bump(1)} aria-label="+">
        <Plus size={14} />
      </button>
    </div>
  );
}

export function Field({ label, hint, children, className = '' }: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-[11px] leading-snug text-faint">{hint}</span> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-raised-2'}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'start-[1.125rem]' : 'start-0.5'}`}
      />
    </button>
  );
}

interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className = '',
  ariaLabel,
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className={`inline-flex rounded-md border border-line bg-raised p-0.5 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 whitespace-nowrap rounded px-2.5 font-medium transition-colors ${size === 'sm' ? 'h-6 text-xs' : 'h-8 text-[13px]'} ${
            o.value === value ? 'bg-raised-2 text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
