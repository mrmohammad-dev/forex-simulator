import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { AlertTriangle, Check, Info, X } from './icons';

const TONE = {
  success: 'border-up/40 text-up',
  error: 'border-down/50 text-down',
  warning: 'border-warn/50 text-warn',
  info: 'border-accent/40 text-accent',
} as const;

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const { t } = useI18n();
  if (toasts.length === 0) return null;
  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-[calc(3.5rem+env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-3 md:bottom-6 md:top-auto"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon = toast.kind === 'success' ? Check : toast.kind === 'info' ? Info : AlertTriangle;
        return (
          <div
            key={toast.id}
            className={`fx-fade-up pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-lg border bg-raised px-3 py-2.5 text-sm shadow-xl ${TONE[toast.kind]}`}
          >
            <Icon size={16} className="mt-0.5 shrink-0" />
            <span className="min-w-0 flex-1 text-ink">{toast.text}</span>
            <button
              onClick={() => controller.dismissToast(toast.id)}
              aria-label={t('common.close')}
              className="shrink-0 text-muted hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
