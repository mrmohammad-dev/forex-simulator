import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Account, CurrencyCode } from '../types';
import { CURRENCIES } from '../types';
import { controller } from '../app/controller';
import { useApp } from '../store/appStore';
import { useI18n } from '../i18n';
import { ALL_SYMBOLS, SPECS } from '../engine/instruments';
import { SPEED_OPTIONS } from '../db/defaults';
import { useInstall } from '../pwa/install';
import { APP_VERSION } from '../version';
import { formatMoney, formatSimTime } from '../utils/format';
import { parseNumber } from '../utils/parse';
import type { TKey } from '../i18n/translate';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { Badge, Panel } from '../components/ui/Display';
import { Field, NumInput, Segmented, Select, Switch, TextInput } from '../components/ui/Fields';
import { Modal } from '../components/ui/Modal';
import { Download, Smartphone, Trash2, Upload, UserPlus, WifiOff, Wifi } from '../components/ui/icons';
import { LanguageToggle } from '../components/layout/LanguageToggle';
import { PageContainer } from './layout';

const LEVERAGES = [1, 2, 5, 10, 20, 30, 50, 100, 200, 300, 400, 500, 1000];

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Panel title={title} bodyClassName="space-y-4 p-4">
      {description ? <p className="-mt-1 text-xs leading-relaxed text-muted">{description}</p> : null}
      {children}
    </Panel>
  );
}

function Message({ kind, children }: { kind: 'error' | 'ok'; children: ReactNode }) {
  return (
    <div role={kind === 'error' ? 'alert' : 'status'} className={`rounded-md border px-3 py-2 text-xs ${kind === 'error' ? 'border-down/40 bg-down/10 text-down' : 'border-up/40 bg-up/10 text-up'}`}>
      {children}
    </div>
  );
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {hint ? <div className="text-xs text-muted">{hint}</div> : null}
      </div>
      <Switch checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Profiles
// ---------------------------------------------------------------------------------------------

function NewProfileDialog({ onClose }: { onClose: () => void }) {
  const { t, err } = useI18n();
  const count = useApp((s) => s.accounts.length);
  const [name, setName] = useState(t('profile.defaultName', { n: count + 1 }));
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [balance, setBalance] = useState('10000');
  const [leverage, setLeverage] = useState('100');
  const [error, setError] = useState<string | null>(null);
  const create = () => {
    const b = parseNumber(balance);
    if (b === null) return setError(t('err.INVALID_AMOUNT'));
    const res = controller.createProfile(name, { currency, initialBalance: b, leverage: Number(leverage) });
    if (!res.ok) return setError(err(res.error));
    onClose();
  };
  return (
    <Modal
      title={t('profile.new')}
      onClose={onClose}
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button className="flex-1" variant="primary" onClick={create}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <Field label={t('profile.name')}>
          <TextInput value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('profile.currency')}>
            <Select value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('account.leverage')}>
            <Select value={leverage} onChange={(e) => setLeverage(e.target.value)}>
              {LEVERAGES.map((l) => (
                <option key={l} value={l}>
                  1:{l}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label={t('account.initialBalance')}>
          <NumInput value={balance} onChange={setBalance} />
        </Field>
        {error ? <Message kind="error">{error}</Message> : null}
      </div>
    </Modal>
  );
}

function RenameDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(account.name);
  return (
    <Modal
      title={t('profile.rename')}
      onClose={onClose}
      footer={
        <>
          <Button className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            className="flex-1"
            variant="primary"
            onClick={() => {
              controller.renameProfile(account.id, name);
              onClose();
            }}
          >
            {t('common.save')}
          </Button>
        </>
      }
    >
      <Field label={t('profile.name')}>
        <TextInput value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </Modal>
  );
}

function ProfilesSection() {
  const { t } = useI18n();
  const accounts = useApp((s) => s.accounts);
  const active = useApp((s) => s.prefs.activeAccountId);
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<Account | null>(null);
  const [deleting, setDeleting] = useState<Account | null>(null);
  return (
    <Section title={t('settings.profiles')} description={t('settings.profilesHint')}>
      <ul className="divide-y divide-line/60 rounded-lg border border-line">
        {accounts.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold">{a.name}</span>
                {a.id === active ? <Badge tone="accent">{t('profile.active')}</Badge> : null}
              </div>
              <div className="num text-xs text-muted">
                {formatMoney(a.balance, a.currency)} · {a.currency} · 1:{a.leverage}
              </div>
            </div>
            <div className="flex gap-1.5">
              {a.id !== active ? (
                <Button size="sm" onClick={() => controller.switchProfile(a.id)}>
                  {t('profile.switch')}
                </Button>
              ) : null}
              <Button size="sm" onClick={() => setRenaming(a)}>
                {t('profile.rename')}
              </Button>
              {accounts.length > 1 ? (
                <Button size="sm" variant="danger" aria-label={t('action.delete')} onClick={() => setDeleting(a)}>
                  <Trash2 size={13} />
                </Button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <Button onClick={() => setCreating(true)}>
        <UserPlus size={15} />
        {t('profile.new')}
      </Button>
      {creating ? <NewProfileDialog onClose={() => setCreating(false)} /> : null}
      {renaming ? <RenameDialog account={renaming} onClose={() => setRenaming(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title={t('profile.delete')}
          message={t('profile.deleteConfirm', { name: deleting.name })}
          confirmLabel={t('action.delete')}
          danger
          onConfirm={() => controller.deleteProfile(deleting.id)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Active account
// ---------------------------------------------------------------------------------------------

function AccountSection() {
  const { t, err } = useI18n();
  const trading = useApp((s) => s.trading);
  const acc = trading?.account;
  const [initial, setInitial] = useState('');
  const [commission, setCommission] = useState('');
  const [stopOut, setStopOut] = useState('');
  const [amount, setAmount] = useState('');
  const [leverage, setLeverage] = useState('100');
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<'reset' | 'resetWithBalance' | null>(null);

  const id = acc?.id;
  useEffect(() => {
    if (!acc) return;
    setInitial(String(acc.initialBalance));
    setCommission(String(acc.commissionPerLot));
    setStopOut(String(acc.stopOutLevel));
    setLeverage(String(acc.leverage));
    setMsg(null);
    // only when switching profile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  if (!acc) return null;

  const ok = (text: string) => setMsg({ kind: 'ok', text });
  const bad = (text: string) => setMsg({ kind: 'error', text });
  const levs = LEVERAGES.includes(acc.leverage) ? LEVERAGES : [...LEVERAGES, acc.leverage].sort((a, b) => a - b);

  const saveCosts = () => {
    const c = parseNumber(commission);
    const s = parseNumber(stopOut);
    if (c === null || s === null) return bad(t('err.INVALID_AMOUNT'));
    const r = controller.updateAccount(acc.id, { commissionPerLot: c, stopOutLevel: s });
    r.ok ? ok(t('settings.saved')) : bad(err(r.error));
  };
  const applyLeverage = () => {
    const r = controller.setLeverage(Number(leverage));
    r.ok ? ok(t('settings.saved')) : bad(err(r.error));
  };
  const money = (sign: 1 | -1) => {
    const a = parseNumber(amount);
    if (a === null || a <= 0) return bad(t('err.INVALID_AMOUNT'));
    const r = controller.adjustBalance(sign * a);
    if (r.ok) {
      setAmount('');
      ok(t('settings.saved'));
    } else bad(err(r.error));
  };
  const reset = (withBalance: boolean) => {
    if (withBalance) {
      const b = parseNumber(initial);
      if (b === null) return bad(t('err.INVALID_AMOUNT'));
      const r = controller.updateAccount(acc.id, { initialBalance: b });
      if (!r.ok) return bad(err(r.error));
    }
    controller.resetAccount(acc.id);
    ok(t('toast.accountReset'));
  };

  return (
    <Section title={`${t('settings.account')} · ${acc.name}`} description={t('settings.accountHint')}>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label={t('account.leverage')} hint={t('settings.leverageHint')}>
          <div className="flex gap-2">
            <Select value={leverage} onChange={(e) => setLeverage(e.target.value)}>
              {levs.map((l) => (
                <option key={l} value={l}>
                  1:{l}
                </option>
              ))}
            </Select>
            <Button onClick={applyLeverage} disabled={Number(leverage) === acc.leverage}>
              {t('common.apply')}
            </Button>
          </div>
        </Field>
        <Field label={t('settings.depositWithdraw')} hint={`${t('account.balance')}: ${formatMoney(acc.balance, acc.currency)}`}>
          <div className="flex gap-2">
            <NumInput value={amount} onChange={setAmount} placeholder="0.00" />
            <Button onClick={() => money(1)}>{t('settings.deposit')}</Button>
            <Button onClick={() => money(-1)}>{t('settings.withdraw')}</Button>
          </div>
        </Field>
        <Field label={t('settings.commission')} hint={t('settings.commissionHint', { ccy: acc.currency })}>
          <NumInput value={commission} onChange={setCommission} />
        </Field>
        <Field label={t('settings.stopOut')} hint={t('settings.stopOutHint')}>
          <NumInput value={stopOut} onChange={setStopOut} />
        </Field>
      </div>
      <Button onClick={saveCosts}>{t('common.save')}</Button>

      <div className="border-t pt-4">
        <Field label={t('account.initialBalance')} hint={t('settings.initialBalanceHint')}>
          <div className="flex flex-wrap gap-2">
            <NumInput className="max-w-[12rem]" value={initial} onChange={setInitial} />
            <Button onClick={() => setConfirm('resetWithBalance')}>{t('settings.applyAndReset')}</Button>
            <Button variant="danger" onClick={() => setConfirm('reset')}>
              {t('settings.resetAccount')}
            </Button>
          </div>
        </Field>
      </div>
      {msg ? <Message kind={msg.kind}>{msg.text}</Message> : null}
      {confirm ? (
        <ConfirmDialog
          title={t('settings.resetAccount')}
          message={t('settings.resetConfirm', { name: acc.name })}
          confirmLabel={t('settings.resetAccount')}
          danger
          onConfirm={() => reset(confirm === 'resetWithBalance')}
          onClose={() => setConfirm(null)}
        />
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Trading + simulation
// ---------------------------------------------------------------------------------------------

function LimitInput({ label, value, onCommit }: { label: string; value: number; onCommit: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <Field label={label}>
      <NumInput
        value={text}
        onChange={(v) => {
          setText(v);
          const n = parseNumber(v);
          if (n !== null && n > 0) onCommit(n);
        }}
      />
    </Field>
  );
}

function TradingSection() {
  const { t } = useI18n();
  const prefs = useApp((s) => s.prefs);
  const l = prefs.lotLimits;
  return (
    <Section title={t('settings.trading')}>
      <div className="grid gap-3.5 sm:grid-cols-4">
        <LimitInput label={t('settings.minLot')} value={l.min} onCommit={(n) => controller.setPrefs({ lotLimits: { ...l, min: n } })} />
        <LimitInput label={t('settings.maxLot')} value={l.max} onCommit={(n) => controller.setPrefs({ lotLimits: { ...l, max: n } })} />
        <LimitInput label={t('settings.lotStep')} value={l.step} onCommit={(n) => controller.setPrefs({ lotLimits: { ...l, step: n } })} />
        <Field label={t('settings.minStop')} hint={t('settings.minStopHint')}>
          <NumInput
            value={String(prefs.minStopPips)}
            onChange={(v) => {
              const n = parseNumber(v);
              if (n !== null && n >= 0) controller.setPrefs({ minStopPips: n });
            }}
          />
        </Field>
      </div>
      <ToggleRow label={t('settings.showBidAsk')} checked={prefs.showBidAsk} onChange={(v) => controller.setPrefs({ showBidAsk: v })} />
      <ToggleRow label={t('settings.showLines')} hint={t('settings.showLinesHint')} checked={prefs.showPositionLines} onChange={(v) => controller.setPrefs({ showPositionLines: v })} />
    </Section>
  );
}

function SpreadRow({ symbol }: { symbol: string }) {
  const spec = SPECS[symbol];
  const override = useApp((s) => s.prefs.spreads[symbol]);
  const current = override ?? spec?.defaultSpreadPips ?? 1;
  const [text, setText] = useState(String(current));
  useEffect(() => setText(String(current)), [current]);
  if (!spec) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="num w-20 shrink-0 text-[13px] font-semibold">{spec.display}</span>
      <NumInput
        className="h-8 w-20 text-center"
        ariaLabel={spec.display}
        value={text}
        onChange={(v) => {
          setText(v);
          const n = parseNumber(v);
          if (n !== null && n >= 0 && n <= 50) controller.setSpread(symbol, n);
        }}
      />
      <span className="text-xs text-faint">pips</span>
      {override !== undefined ? (
        <button className="text-[11px] text-muted underline hover:text-ink" onClick={() => controller.setSpread(symbol, null)}>
          {spec.defaultSpreadPips}
        </button>
      ) : null}
    </div>
  );
}

const VOLS = [0.5, 1, 1.5, 2];

function SimulationSection() {
  const { t, err } = useI18n();
  const prefs = useApp((s) => s.prefs);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const vol = VOLS.includes(prefs.volatilityMultiplier) ? String(prefs.volatilityMultiplier) : String(prefs.volatilityMultiplier);
  const volOptions = VOLS.includes(prefs.volatilityMultiplier) ? VOLS : [...VOLS, prefs.volatilityMultiplier].sort((a, b) => a - b);
  const regenerate = () => {
    const r = controller.regenerateMarket();
    setMsg(r.ok ? null : err(r.error));
  };
  return (
    <Section title={t('settings.simulation')} description={t('settings.simulationHint')}>
      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field label={t('sim.speed')} hint={t('settings.speedHint')}>
          <Select value={String(prefs.speed)} onChange={(e) => controller.setSpeed(Number(e.target.value))}>
            {(SPEED_OPTIONS as readonly number[]).includes(prefs.speed) ? null : <option value={prefs.speed}>{prefs.speed}×</option>}
            {SPEED_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}×{s === 1 ? ` (${t('sim.realtime')})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('settings.volatility')} hint={t('settings.volatilityHint')}>
          <Segmented<string>
            className="w-full"
            value={vol}
            onChange={(v) => controller.setPrefs({ volatilityMultiplier: Number(v) })}
            options={volOptions.map((v) => ({ value: String(v), label: `${v}×` }))}
          />
        </Field>
      </div>
      <ToggleRow label={t('settings.dynamicSpread')} hint={t('settings.dynamicSpreadHint')} checked={prefs.dynamicSpread} onChange={(v) => controller.setPrefs({ dynamicSpread: v })} />

      <div>
        <div className="mb-2 text-sm font-medium">{t('settings.spreads')}</div>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {ALL_SYMBOLS.map((s) => (
            <SpreadRow key={s} symbol={s} />
          ))}
        </div>
      </div>

      <div className="border-t pt-4">
        <div className="mb-1 text-sm font-medium">{t('settings.regenerate')}</div>
        <p className="mb-2 text-xs text-muted">{t('settings.regenerateHint', { seed: controller.getSeed() })}</p>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          {t('settings.regenerate')}
        </Button>
        {msg ? (
          <div className="mt-2">
            <Message kind="error">{msg}</Message>
          </div>
        ) : null}
      </div>
      {confirm ? (
        <ConfirmDialog title={t('settings.regenerate')} message={t('settings.regenerateConfirm')} confirmLabel={t('settings.regenerate')} danger onConfirm={regenerate} onClose={() => setConfirm(false)} />
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// Data (backup / restore / reset)
// ---------------------------------------------------------------------------------------------

function DataSection() {
  const { t } = useI18n();
  const storageOk = useApp((s) => s.storageOk);
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetAll, setResetAll] = useState(false);

  const onFile = async (file: File | undefined) => {
    setError(null);
    if (!file) return;
    try {
      setPending(await file.text());
    } catch {
      setError(t('backup.err.READ'));
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  const doImport = async () => {
    if (pending === null) return;
    const res = await controller.importBackup(pending);
    setPending(null);
    if (!res.ok) setError(`${t(`backup.err.${res.error}` as TKey)}${res.detail ? ` (${res.detail})` : ''}`);
  };
  const doExport = async () => {
    setError(null);
    const res = await controller.exportBackup();
    if (!res.ok) setError(t('backup.err.NO_STORAGE'));
  };

  return (
    <Section title={t('settings.data')} description={t('settings.dataHint')}>
      <div className="flex flex-wrap gap-2">
        <Button onClick={doExport} disabled={!storageOk}>
          <Download size={15} />
          {t('settings.exportBackup')}
        </Button>
        <Button onClick={() => fileRef.current?.click()} disabled={!storageOk}>
          <Upload size={15} />
          {t('settings.importBackup')}
        </Button>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0])} />
        <Button variant="danger" onClick={() => setResetAll(true)} className="ms-auto">
          <Trash2 size={15} />
          {t('settings.resetAll')}
        </Button>
      </div>
      {error ? <Message kind="error">{error}</Message> : null}
      {pending !== null ? (
        <ConfirmDialog title={t('settings.importBackup')} message={t('settings.importConfirm')} confirmLabel={t('settings.importBackup')} danger onConfirm={() => void doImport()} onClose={() => setPending(null)} />
      ) : null}
      {resetAll ? (
        <ConfirmDialog title={t('settings.resetAll')} message={t('settings.resetAllConfirm')} confirmLabel={t('settings.resetAll')} danger onConfirm={() => void controller.resetAllData()} onClose={() => setResetAll(false)} />
      ) : null}
    </Section>
  );
}

// ---------------------------------------------------------------------------------------------
// App / PWA
// ---------------------------------------------------------------------------------------------

function AppSection() {
  const { t } = useI18n();
  const pwa = useApp((s) => s.pwa);
  const storageOk = useApp((s) => s.storageOk);
  const simTime = useApp((s) => s.simTime);
  const { canInstall, installed, install } = useInstall();
  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-muted">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
  return (
    <Section title={t('settings.app')}>
      <div className="divide-y divide-line/60">
        {row(t('settings.version'), <span className="num">{APP_VERSION}</span>)}
        {row(t('settings.connection'), pwa.online ? <Badge tone="up"><Wifi size={11} className="me-1" />{t('pwa.online')}</Badge> : <Badge tone="neutral"><WifiOff size={11} className="me-1" />{t('pwa.offline')}</Badge>)}
        {row(t('settings.offlineReady'), pwa.offlineReady ? <Badge tone="up">{t('common.yes')}</Badge> : <Badge tone="neutral">{t('settings.notYet')}</Badge>)}
        {row(t('settings.storage'), storageOk ? <Badge tone="up">IndexedDB</Badge> : <Badge tone="warn">{t('settings.memoryOnly')}</Badge>)}
        {row(t('sim.clock'), <span className="num">{simTime ? `${formatSimTime(simTime)} UTC` : '—'}</span>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {canInstall ? (
          <Button variant="primary" onClick={() => void install()}>
            <Smartphone size={15} />
            {t('settings.install')}
          </Button>
        ) : installed ? (
          <Badge tone="up">{t('settings.installed')}</Badge>
        ) : (
          <p className="text-xs leading-relaxed text-muted">{t('settings.installHint')}</p>
        )}
        {pwa.updateAvailable ? (
          <Button variant="primary" onClick={() => controller.applyUpdate()}>
            {t('pwa.reload')}
          </Button>
        ) : null}
      </div>
    </Section>
  );
}

export function SettingsPage() {
  const { t } = useI18n();
  return (
    <PageContainer className="grid items-start gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Section title={t('settings.language')}>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">{t('settings.languageHint')}</p>
            <LanguageToggle />
          </div>
        </Section>
        <ProfilesSection />
        <AccountSection />
      </div>
      <div className="space-y-4">
        <TradingSection />
        <SimulationSection />
        <DataSection />
        <AppSection />
        <Section title={t('settings.about')}>
          <p className="text-[13px] leading-relaxed text-ink/90">{t('common.disclaimer')}</p>
          <p className="text-xs leading-relaxed text-muted">
            {t('settings.attribution')}{' '}
            <a className="text-accent underline" href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">
              TradingView
            </a>
          </p>
        </Section>
      </div>
    </PageContainer>
  );
}
