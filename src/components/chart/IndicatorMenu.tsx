import { useEffect, useState, type ReactNode } from 'react';
import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import type { IndicatorSettings } from '../../types';
import { parseNumber } from '../../utils/parse';
import { Button } from '../ui/Button';
import { NumInput, Switch } from '../ui/Fields';
import { Modal } from '../ui/Modal';
import { COLORS } from '../../chart/ChartController';

function ParamInput({ label, value, min, max, float = false, onCommit }: { label: string; value: number; min: number; max: number; float?: boolean; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <label className="flex items-center gap-1.5 text-[11px] text-muted">
      {label}
      <NumInput
        className="h-8 w-16 text-center"
        ariaLabel={label}
        value={text}
        onChange={(v) => {
          setText(v);
          const n = parseNumber(v);
          if (n !== null && n >= min && n <= max && (float || Number.isInteger(n))) onCommit(n);
        }}
      />
    </label>
  );
}

function Row({ name, color, enabled, on, children, hint }: { name: string; color: string; enabled: boolean; on: (v: boolean) => void; children: ReactNode; hint: string }) {
  return (
    <div className="border-b py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
          <div className="min-w-0">
            <div className="text-sm font-semibold">{name}</div>
            <div className="truncate text-[11px] text-faint">{hint}</div>
          </div>
        </div>
        <Switch checked={enabled} onChange={on} label={name} />
      </div>
      {enabled ? <div className="mt-2.5 flex flex-wrap items-center gap-3 ps-5">{children}</div> : null}
    </div>
  );
}

export function IndicatorMenu({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const ind = useApp((s) => s.indicators);
  const set = <K extends keyof IndicatorSettings>(key: K, patch: Partial<IndicatorSettings[K]>) =>
    controller.setIndicators({ [key]: { ...ind[key], ...patch } } as Partial<IndicatorSettings>);

  return (
    <Modal
      title={t('chart.indicators')}
      onClose={onClose}
      footer={
        <>
          <Button className="flex-1" onClick={() => controller.resetIndicators()}>
            {t('common.reset')}
          </Button>
          <Button className="flex-1" variant="primary" onClick={onClose}>
            {t('common.done')}
          </Button>
        </>
      }
    >
      <Row name="SMA" color={COLORS.sma} enabled={ind.sma.enabled} on={(v) => set('sma', { enabled: v })} hint={t('ind.sma')}>
        <ParamInput label={t('ind.period')} value={ind.sma.period} min={2} max={500} onCommit={(n) => set('sma', { period: n })} />
      </Row>
      <Row name="EMA" color={COLORS.ema} enabled={ind.ema.enabled} on={(v) => set('ema', { enabled: v })} hint={t('ind.ema')}>
        <ParamInput label={t('ind.period')} value={ind.ema.period} min={2} max={500} onCommit={(n) => set('ema', { period: n })} />
      </Row>
      <Row name="Bollinger Bands" color={COLORS.bb} enabled={ind.bb.enabled} on={(v) => set('bb', { enabled: v })} hint={t('ind.bb')}>
        <ParamInput label={t('ind.period')} value={ind.bb.period} min={2} max={500} onCommit={(n) => set('bb', { period: n })} />
        <ParamInput label={t('ind.deviation')} value={ind.bb.mult} min={0.5} max={10} float onCommit={(n) => set('bb', { mult: n })} />
      </Row>
      <Row name="RSI" color={COLORS.rsi} enabled={ind.rsi.enabled} on={(v) => set('rsi', { enabled: v })} hint={t('ind.rsi')}>
        <ParamInput label={t('ind.period')} value={ind.rsi.period} min={2} max={200} onCommit={(n) => set('rsi', { period: n })} />
      </Row>
      <Row name="MACD" color={COLORS.macd} enabled={ind.macd.enabled} on={(v) => set('macd', { enabled: v })} hint={t('ind.macd')}>
        <ParamInput label={t('ind.fast')} value={ind.macd.fast} min={2} max={100} onCommit={(n) => set('macd', { fast: n })} />
        <ParamInput label={t('ind.slow')} value={ind.macd.slow} min={3} max={200} onCommit={(n) => set('macd', { slow: n })} />
        <ParamInput label={t('ind.signal')} value={ind.macd.signal} min={2} max={100} onCommit={(n) => set('macd', { signal: n })} />
      </Row>
    </Modal>
  );
}
