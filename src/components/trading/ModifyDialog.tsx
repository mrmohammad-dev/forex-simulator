import { useState } from 'react';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPECS } from '../../engine/instruments';
import { exitPrice } from '../../trading/execution';
import { formatPrice } from '../../utils/format';
import { parseNumber } from '../../utils/parse';
import { Button } from '../ui/Button';
import { Field, Stepper } from '../ui/Fields';
import { Modal } from '../ui/Modal';
import { SideCell, SymbolCell } from './shared';

export type ModifyTarget = { kind: 'position'; ticket: number } | { kind: 'order'; ticket: number };

export function ModifyDialog({ target, onClose }: { target: ModifyTarget; onClose: () => void }) {
  const { t, err } = useI18n();
  const position = useApp((s) => (target.kind === 'position' ? s.trading?.positions.find((p) => p.ticket === target.ticket) : undefined));
  const order = useApp((s) => (target.kind === 'order' ? s.trading?.orders.find((o) => o.ticket === target.ticket) : undefined));
  const item = position ?? order;
  const quote = useApp((s) => (item ? s.quotes[item.symbol] : undefined));
  const [price, setPrice] = useState(order ? order.price.toFixed(SPECS[order.symbol]?.digits ?? 5) : '');
  const [sl, setSl] = useState(item?.sl != null ? item.sl.toFixed(SPECS[item.symbol]?.digits ?? 5) : '');
  const [tp, setTp] = useState(item?.tp != null ? item.tp.toFixed(SPECS[item.symbol]?.digits ?? 5) : '');
  const [error, setError] = useState<string | null>(null);
  if (!item || !quote) return null;
  const spec = SPECS[item.symbol];
  if (!spec) return null;

  const save = () => {
    setError(null);
    const slN = sl.trim() === '' ? null : parseNumber(sl);
    const tpN = tp.trim() === '' ? null : parseNumber(tp);
    if ((sl.trim() !== '' && slN === null) || (tp.trim() !== '' && tpN === null)) return setError(t('err.INVALID_PRICE'));
    const res =
      target.kind === 'position'
        ? controller.modifyPosition(target.ticket, slN, tpN)
        : (() => {
            const p = parseNumber(price);
            if (p === null) return null;
            return controller.modifyOrder(target.ticket, p, slN, tpN);
          })();
    if (res === null) return setError(t('err.INVALID_PRICE'));
    if (!res.ok) return setError(err(res.error));
    onClose();
  };

  const ref = position ? exitPrice(position.side, quote) : quote.bid;
  return (
    <Modal
      title={`${t(target.kind === 'position' ? 'modify.titlePosition' : 'modify.titleOrder')} #${item.ticket}`}
      onClose={onClose}
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button className="flex-1" variant="primary" onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-2 text-sm">
        <SymbolCell symbol={item.symbol} />
        {position ? <SideCell side={position.side} /> : null}
        <span className="ms-auto text-xs text-muted">
          Bid <span className="num text-ink">{formatPrice(quote.bid, spec.digits)}</span> · Ask <span className="num text-ink">{formatPrice(quote.ask, spec.digits)}</span>
        </span>
      </div>
      <div className="space-y-3.5">
        {order ? (
          <Field label={t('ticket.entryPrice')}>
            <Stepper value={price} onChange={setPrice} step={spec.pipSize} decimals={spec.digits} fallback={order.price} />
          </Field>
        ) : null}
        <Field label={t('ticket.stopLoss')} hint={t('modify.hint')}>
          <Stepper value={sl} onChange={setSl} step={spec.pipSize} decimals={spec.digits} fallback={ref} placeholder="—" />
        </Field>
        <Field label={t('ticket.takeProfit')}>
          <Stepper value={tp} onChange={setTp} step={spec.pipSize} decimals={spec.digits} fallback={ref} placeholder="—" />
        </Field>
        {error ? (
          <div role="alert" className="rounded-md border border-down/40 bg-down/10 px-3 py-2 text-xs text-down">
            {error}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
