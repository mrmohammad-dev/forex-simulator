import { describe, expect, it } from 'vitest';
import { en } from './en';
import { fa } from './fa';
import { translate, translateError } from './translate';
import type { TKey } from './en';

const placeholders = (s: string): string[] => (s.match(/\{[A-Za-z]+\}/g) ?? []).sort();

describe('translations', () => {
  const keys = Object.keys(en) as TKey[];
  it('Persian defines exactly the English keys', () => {
    expect(Object.keys(fa).sort()).toEqual([...keys].sort());
  });
  it('no translation is empty and placeholders match between languages', () => {
    for (const k of keys) {
      expect(en[k].trim().length > 0).toBe(true);
      expect(fa[k].trim().length > 0).toBe(true);
      expect(placeholders(fa[k])).toEqual(placeholders(en[k]));
    }
  });
  it('interpolates parameters and falls back to the key for unknown strings', () => {
    expect(translate('en', 'toast.closedMany', { n: 3 })).toBe('3 positions closed');
    expect(translate('fa', 'toast.closedMany', { n: 3 })).toBe('3 معامله بسته شد');
    expect(translate('en', 'nope' as TKey)).toBe('nope');
  });
  it('translates trade errors with parameters', () => {
    expect(translateError('en', { code: 'LOTS_BELOW_MIN', params: { min: 0.01 } })).toBe('Lot size is below the minimum of 0.01.');
    expect(translateError('fa', { code: 'INSUFFICIENT_MARGIN', params: { required: '$5', free: '$1' } })).toContain('$5');
  });
});
