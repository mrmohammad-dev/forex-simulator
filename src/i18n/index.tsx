import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import type { Language } from '../types';
import type { TradeError } from '../utils/result';
import { useApp } from '../store/appStore';
import { translate, translateError, type TKey, type TParams } from './translate';

export interface I18n {
  lang: Language;
  dir: 'ltr' | 'rtl';
  t: (key: TKey, params?: TParams) => string;
  err: (e: TradeError) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const lang = useApp((s) => s.prefs.language);
  const value = useMemo<I18n>(
    () => ({
      lang,
      dir: lang === 'fa' ? 'rtl' : 'ltr',
      t: (key, params) => translate(lang, key, params),
      err: (e) => translateError(lang, e),
    }),
    [lang],
  );
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = value.dir;
    document.title = translate(lang, 'app.title');
  }, [lang, value.dir]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n must be used inside I18nProvider');
  return v;
}
