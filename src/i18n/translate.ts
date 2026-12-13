import type { Language } from '../types';
import type { TradeError } from '../utils/result';
import { en, type TKey } from './en';
import { fa } from './fa';

export type { TKey };
export type TParams = Record<string, string | number>;

/** Pure translation function (also usable outside React, e.g. by the controller). */
export function translate(lang: Language, key: TKey, params?: TParams): string {
  const dict: Record<string, string> = lang === 'fa' ? fa : en;
  let s = dict[key] ?? (en as Record<string, string>)[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function translateError(lang: Language, e: TradeError): string {
  return translate(lang, `err.${e.code}` as TKey, e.params);
}
