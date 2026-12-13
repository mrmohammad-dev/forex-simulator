import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'buy' | 'sell' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md' | 'lg';

const VARIANT: Record<Variant, string> = {
  primary: 'bg-accent text-white hover:brightness-110',
  buy: 'bg-buy text-white hover:brightness-110',
  sell: 'bg-sell text-white hover:brightness-110',
  ghost: 'text-muted hover:bg-raised hover:text-ink',
  danger: 'bg-down/15 text-down hover:bg-down/25',
  subtle: 'border border-line bg-raised text-ink hover:bg-raised-2',
};
const SIZE: Record<Size, string> = {
  sm: 'h-7 gap-1 px-2.5 text-xs',
  md: 'h-9 gap-1.5 px-3.5 text-sm',
  lg: 'h-11 gap-2 px-5 text-sm',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

export function Button({ variant = 'subtle', size = 'md', className = '', type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-40 ${VARIANT[variant]} ${SIZE[size]} ${className}`}
      {...rest}
    />
  );
}
