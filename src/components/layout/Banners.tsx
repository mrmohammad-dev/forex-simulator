import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { Button } from '../ui/Button';
import { AlertTriangle, Info } from '../ui/icons';

function Bar({ tone, children, action }: { tone: 'warn' | 'info'; children: string; action?: { label: string; run: () => void } }) {
  const Icon = tone === 'warn' ? AlertTriangle : Info;
  return (
    <div className={`flex items-center gap-2 border-b px-3 py-1.5 text-xs ${tone === 'warn' ? 'bg-warn/10 text-warn' : 'bg-accent/10 text-accent'}`}>
      <Icon size={14} className="shrink-0" />
      <span className="min-w-0 flex-1 text-ink/90">{children}</span>
      {action ? (
        <Button size="sm" variant={tone === 'warn' ? 'subtle' : 'primary'} onClick={action.run}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

export function Banners() {
  const { t } = useI18n();
  const storageOk = useApp((s) => s.storageOk);
  const persistError = useApp((s) => s.persistError);
  const update = useApp((s) => s.pwa.updateAvailable);
  const metricsError = useApp((s) => s.metricsError);
  return (
    <>
      {!storageOk ? (
        <Bar tone="warn" action={{ label: t('common.retry'), run: () => controller.retryStorage() }}>
          {t('banner.storageUnavailable')}
        </Bar>
      ) : persistError ? (
        <Bar tone="warn">{t('banner.saveFailed', { error: persistError.slice(0, 120) })}</Bar>
      ) : null}
      {metricsError ? <Bar tone="warn">{t('banner.noConversion')}</Bar> : null}
      {update ? (
        <Bar tone="info" action={{ label: t('pwa.reload'), run: () => controller.applyUpdate() }}>
          {t('pwa.updateAvailable')}
        </Bar>
      ) : null}
    </>
  );
}
