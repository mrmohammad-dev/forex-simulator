import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { Select } from '../ui/Fields';

export function ProfileSelect({ className = '' }: { className?: string }) {
  const { t } = useI18n();
  const accounts = useApp((s) => s.accounts);
  const active = useApp((s) => s.prefs.activeAccountId);
  return (
    <Select
      aria-label={t('profile.active')}
      title={t('profile.active')}
      className={`h-8 text-xs ${className}`}
      value={active}
      onChange={(e) => controller.switchProfile(e.target.value)}
    >
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </Select>
  );
}
