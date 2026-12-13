import { controller } from '../../app/controller';
import { useI18n } from '../../i18n';
import { Segmented } from '../ui/Fields';
import type { Language } from '../../types';

export function LanguageToggle() {
  const { lang, t } = useI18n();
  return (
    <Segmented<Language>
      size="sm"
      ariaLabel={t('settings.language')}
      value={lang}
      onChange={(l) => controller.setLanguage(l)}
      options={[
        { value: 'en', label: 'EN' },
        { value: 'fa', label: 'فا' },
      ]}
    />
  );
}
