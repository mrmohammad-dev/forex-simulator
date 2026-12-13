import { controller } from '../../app/controller';
import { useApp } from '../../store/appStore';
import { useI18n } from '../../i18n';
import { SPEED_OPTIONS } from '../../db/defaults';
import { Select } from '../ui/Fields';
import { Pause, Play } from '../ui/icons';

export function SimControls({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n();
  const paused = useApp((s) => s.prefs.paused);
  const speed = useApp((s) => s.prefs.speed);
  const speeds: number[] = SPEED_OPTIONS.includes(speed as (typeof SPEED_OPTIONS)[number]) ? [...SPEED_OPTIONS] : [...SPEED_OPTIONS, speed].sort((a, b) => a - b);
  return (
    <div className="flex items-center gap-1.5">
      <button
        onClick={() => controller.togglePause()}
        aria-label={paused ? t('sim.resume') : t('sim.pause')}
        title={paused ? t('sim.resume') : t('sim.pause')}
        className={`flex h-8 w-8 items-center justify-center rounded-md border border-line transition-colors ${paused ? 'bg-warn/15 text-warn' : 'bg-raised text-ink hover:bg-raised-2'}`}
      >
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
      <Select
        aria-label={t('sim.speed')}
        title={t('sim.speed')}
        className={`h-8 text-xs ${compact ? 'w-[4.5rem]' : 'w-20'}`}
        value={String(speed)}
        onChange={(e) => controller.setSpeed(Number(e.target.value))}
      >
        {speeds.map((s) => (
          <option key={s} value={s}>
            {s}×
          </option>
        ))}
      </Select>
    </div>
  );
}
