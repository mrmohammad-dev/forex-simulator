import { useEffect, useMemo, useState } from 'react';
import type { PendingKind, QuoteBook, Side } from '../../types';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { STANDARD_LOTS } from '../../trading/lots';
import { requiredMargin } from '../../trading/margin';
import { pipValue } from '../../trading/pnl';
import { entryPrice } from '../../trading/execution';
import { priceToPips } from '../../trading/pips';
import { formatMoney, formatPips, formatPrice } from '../../utils/format';
import { roundTo } from '../../utils/math';
import { parseNumber } from '../../utils/parse';
import { Button } from '../ui/Button';
import { PriceText } from '../ui/Display';
import { Field, NumInput, Segmented, Select, Stepper } from '../ui/Fields';
import type { TKey } from '../../i18n/translate';

type Mode = 'MARKET' | 'PENDING';
interface StopState {
  raw: string;
  mode: 'pips' | 'price';
}

const PENDING_KINDS: PendingKind[] = ['BUY_LIMIT', 'SELL_LIMIT', 'BUY_STOP', 'SELL_STOP'];

function defaultPendingPrice(kind: PendingKind, bid: number, ask: number, pipSize: number, digits: number): string {
  const d = 10 * pipSize;
  const p = kind === 'BUY_LIMIT' ? ask - d : kind === 'SELL_LIMIT' ? bid + d : kind === 'BUY_STOP' ? ask + d : bid - d;
  return p.toFixed(digits);
}

/** SL/TP as an absolute price: null = not set, undefined = invalid text. */
function resolveStop(kind: 'SL' | 'TP', side: Side, entry: number, st: StopState, pipSize: number, digits: number): number | null | undefined {
  if (st.raw.trim() === '') return null;
  const n = parseNumber(st.raw);
  if (n === null || n <= 0) return undefined;
  if (st.mode === 'price') return n;
  const against = kind === 'SL';
  const up = (side === 'BUY') !== against; // BUY: TP above / SL below; SELL: the opposite
  return roundTo(up ? entry + n * pipSize : entry - n * pipSize, digits);
}

function InfoRow({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-muted">{label}</span>
      <span className={`num font-medium ${tone ?? 'text-ink'}`}>{value}</span>
    </div>
  );
}

function StopField({ label, state, onChange }: { label: string; state: StopState; onChange: (s: StopState) => void }) {
  const { t } = useI18n();
  return (
    <Field label={label}>
      <div className="flex gap-1.5">
        <NumInput
          value={state.raw}
          onChange={(raw) => onChange({ ...state, raw })}
          placeholder={state.mode === 'pips' ? t('ticket.pips') : t('ticket.price')}
          ariaLabel={label}
        />
        <button
          type="button"
          onClick={() => onChange({ raw: '', mode: state.mode === 'pips' ? 'price' : 'pips' })}
          className="h-9 shrink-0 rounded-md border border-line bg-raised px-2 text-[11px] font-semibold text-muted transition-colors hover:text-ink"
          title={t('ticket.switchMode')}
        >
          {state.mode === 'pips' ? t('ticket.pips') : t('ticket.price')}
        </button>
      </div>
    </Field>
  );
}

interface Props {
  symbol: string;
  /** Phone bottom sheet: the side was chosen on the docked bar, only one confirm button is shown. */
  side?: Side;
  onDone?: () => void;
}

export function OrderTicket({ symbol, side, onDone }: Props) {
  const { t, err } = useI18n();
  const spec = SPECS[symbol];
  const quote = useApp((s) => s.quotes[symbol]);
  const quotes = useApp((s) => s.quotes);
  const trading = useApp((s) => s.trading);
  const metrics = useApp((s) => s.metrics);
  const limits = useApp((s) => s.prefs.lotLimits);

  const [mode, setMode] = useState<Mode>('MARKET');
  const [kind, setKind] = useState<PendingKind>('BUY_LIMIT');
  const [chosen, setChosen] = useState<Side>(side ?? 'BUY');
  const [lots, setLots] = useState('0.10');
  const [price, setPrice] = useState('');
  const [sl, setSl] = useState<StopState>({ raw: '', mode: 'pips' });
  const [tp, setTp] = useState<StopState>({ raw: '', mode: 'pips' });
  const [error, setError] = useState<string | null>(null);

  // sensible default entry price whenever the pending type or instrument changes
  useEffect(() => {
    const q = controller.getQuote(symbol);
    if (mode === 'PENDING' && q && spec) setPrice(defaultPendingPrice(kind, q.bid, q.ask, spec.pipSize, spec.digits));
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, kind, symbol]);

  const lotsNum = parseNumber(lots);
  const currency = trading?.account.currency ?? 'USD';
  const leverage = trading?.account.leverage ?? 100;

  const info = useMemo(() => {
    if (!spec || lotsNum === null || lotsNum <= 0) return null;
    const book: QuoteBook = quotes;
    const margin = requiredMargin(spec, lotsNum, leverage, currency, book);
    const pv = pipValue(spec, lotsNum, currency, book);
    return { margin: margin.ok ? margin.value : null, pv: pv.ok ? pv.value : null };
  }, [spec, lotsNum, leverage, currency, quotes]);

  if (!spec || !quote) return null;

  const pendingSide: Side = kind.startsWith('BUY') ? 'BUY' : 'SELL';
  const effSide: Side = mode === 'PENDING' ? pendingSide : chosen;
  const priceNum = parseNumber(price);
  const refEntry = mode === 'PENDING' ? priceNum ?? quote.ask : entryPrice(effSide, quote);

  // risk estimate from the stop loss
  let riskPips: number | null = null;
  if (sl.raw.trim() !== '') {
    const n = parseNumber(sl.raw);
    if (n !== null && n > 0) riskPips = sl.mode === 'pips' ? n : Math.abs(priceToPips(spec, refEntry - n));
  }
  const risk = riskPips !== null && info?.pv != null ? riskPips * info.pv : null;
  const freeAfter = metrics && info?.margin != null ? metrics.freeMargin - info.margin : null;

  const submit = (s: Side) => {
    setError(null);
    if (lotsNum === null) return setError(t('err.LOTS_INVALID'));
    const entry = mode === 'PENDING' ? priceNum : entryPrice(s, quote);
    if (entry === null) return setError(t('err.INVALID_PRICE'));
    const slP = resolveStop('SL', s, entry, sl, spec.pipSize, spec.digits);
    const tpP = resolveStop('TP', s, entry, tp, spec.pipSize, spec.digits);
    if (slP === undefined || tpP === undefined) return setError(t('err.INVALID_PRICE'));
    const res =
      mode === 'PENDING'
        ? controller.placePending({ symbol, kind, lots: lotsNum, price: entry, sl: slP, tp: tpP })
        : controller.placeMarket({ symbol, side: s, lots: lotsNum, sl: slP, tp: tpP });
    if (!res.ok) return setError(err(res.error));
    setSl({ ...sl, raw: '' });
    setTp({ ...tp, raw: '' });
    onDone?.();
  };

  const lotChips = (
    <div className="flex flex-wrap gap-1.5">
      {STANDARD_LOTS.map((v) => {
        const label = v.toFixed(2);
        const on = lotsNum !== null && Math.abs(lotsNum - v) < 1e-9;
        return (
          <button
            key={v}
            type="button"
            onClick={() => setLots(label)}
            className={`num h-7 min-w-[3rem] rounded-md border px-2 text-xs font-semibold transition-colors ${
              on ? 'border-accent bg-accent/15 text-accent' : 'border-line bg-raised text-muted hover:text-ink'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );

  const spreadPips = priceToPips(spec, quote.ask - quote.bid);

  return (
    <div className="space-y-3.5">
      <Segmented<Mode>
        className="w-full"
        ariaLabel={t('ticket.orderType')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'MARKET', label: t('ticket.market') },
          { value: 'PENDING', label: t('ticket.pending') },
        ]}
      />

      {mode === 'PENDING' ? (
        <div className="grid grid-cols-1 gap-3">
          <Field label={t('ticket.orderType')}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as PendingKind)}>
              {PENDING_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`order.kind.${k}` as TKey)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('ticket.entryPrice')}>
            <Stepper value={price} onChange={setPrice} step={spec.pipSize} decimals={spec.digits} min={0} fallback={quote.bid} ariaLabel={t('ticket.entryPrice')} />
          </Field>
        </div>
      ) : side ? (
        <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label={t('col.direction')}>
          {(['BUY', 'SELL'] as const).map((sd) => {
            const on = chosen === sd;
            const price = sd === 'BUY' ? quote.ask : quote.bid;
            const tone = sd === 'BUY' ? 'border-buy bg-buy/20 text-buy' : 'border-sell bg-sell/20 text-sell';
            return (
              <button
                key={sd}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setChosen(sd)}
                className={`flex h-11 flex-col items-center justify-center rounded-md border text-xs font-bold transition-colors ${on ? tone : 'border-line bg-raised text-muted'}`}
              >
                <span>{t(`side.${sd}` as TKey)}</span>
                <span className="num text-[11px] font-medium opacity-90">{formatPrice(price, spec.digits)}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <Field label={t('ticket.volume')} hint={t('ticket.limits', { min: limits.min.toFixed(2), max: String(limits.max) })}>
        <Stepper value={lots} onChange={setLots} step={limits.step} decimals={2} min={limits.min} fallback={0.1} ariaLabel={t('ticket.volume')} />
      </Field>
      {lotChips}

      <div className="grid grid-cols-2 gap-2.5">
        <StopField label={t('ticket.stopLoss')} state={sl} onChange={setSl} />
        <StopField label={t('ticket.takeProfit')} state={tp} onChange={setTp} />
      </div>

      <div className="space-y-1 rounded-md border border-line bg-raised/50 p-2.5">
        <InfoRow label={t('ticket.margin')} value={info?.margin != null ? formatMoney(info.margin, currency) : '—'} />
        <InfoRow
          label={t('account.freeMargin')}
          value={freeAfter !== null ? formatMoney(freeAfter, currency) : '—'}
          tone={freeAfter !== null && freeAfter < 0 ? 'text-down' : undefined}
        />
        <InfoRow label={t('ticket.pipValue')} value={info?.pv != null ? formatMoney(info.pv, currency) : '—'} />
        {risk !== null ? <InfoRow label={t('ticket.risk')} value={`${formatMoney(risk, currency)} · ${formatPips(riskPips)} ${t('ticket.pips')}`} tone="text-down" /> : null}
      </div>

      {error ? (
        <div role="alert" className="rounded-md border border-down/40 bg-down/10 px-3 py-2 text-xs text-down">
          {error}
        </div>
      ) : null}

      {mode === 'PENDING' ? (
        <Button size="lg" variant={pendingSide === 'BUY' ? 'buy' : 'sell'} className="w-full" onClick={() => submit(pendingSide)}>
          {t('ticket.place', { kind: t(`order.kind.${kind}` as TKey) })}
        </Button>
      ) : side ? (
        <Button size="lg" variant={chosen === 'BUY' ? 'buy' : 'sell'} className="w-full" onClick={() => submit(chosen)}>
          {t('ticket.confirm', { side: t(`side.${chosen}` as TKey), lots: lotsNum !== null ? lotsNum.toFixed(2) : '—', symbol: spec.display })}
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => submit('SELL')}
            className="flex h-[4.25rem] flex-col items-center justify-center gap-1 rounded-lg bg-sell text-white transition active:scale-[0.98] hover:brightness-110"
          >
            <span className="text-xs font-bold tracking-wide">{t('side.SELL')}</span>
            <PriceText price={quote.bid} digits={spec.digits} size="lg" tone="text-white" />
          </button>
          <button
            type="button"
            onClick={() => submit('BUY')}
            className="flex h-[4.25rem] flex-col items-center justify-center gap-1 rounded-lg bg-buy text-white transition active:scale-[0.98] hover:brightness-110"
          >
            <span className="text-xs font-bold tracking-wide">{t('side.BUY')}</span>
            <PriceText price={quote.ask} digits={spec.digits} size="lg" tone="text-white" />
          </button>
        </div>
      )}
      <p className="text-center text-[11px] text-faint">
        {t('market.spread')}: <span className="num">{formatPips(spreadPips)}</span> {t('ticket.pips')} · {t('common.simulatedPrices')}
      </p>
    </div>
  );
}
