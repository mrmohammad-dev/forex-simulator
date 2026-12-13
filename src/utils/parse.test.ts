import { describe, expect, it } from 'vitest';
import { formatInput, parseNumber } from './parse';

describe('parseNumber', () => {
  it('parses plain and decimal numbers', () => {
    expect(parseNumber('1.0850')).toBe(1.085);
    expect(parseNumber(' 42 ')).toBe(42);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('-3')).toBe(-3);
    expect(parseNumber('10,000')).toBe(10);
  });
  it('accepts Persian and Arabic digits and separators', () => {
    expect(parseNumber('۱٫۰۸۵')).toBe(1.085);
    expect(parseNumber('٠٫٠١')).toBe(0.01);
    expect(parseNumber('۱۰۰۰')).toBe(1000);
  });
  it('rejects garbage', () => {
    for (const bad of ['', '   ', 'abc', '1.2.3', '--1', '1e5', 'NaN', 'Infinity']) expect(parseNumber(bad)).toBeNull();
  });
  it('formats inputs with fixed decimals', () => {
    expect(formatInput(1.1, 5)).toBe('1.10000');
    expect(formatInput(NaN, 2)).toBe('');
  });
});
