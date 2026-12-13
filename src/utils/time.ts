const DAY = 86400;

/** Day of week from epoch seconds: 0 = Monday … 6 = Sunday (1970-01-01 was a Thursday). */
export function dayOfWeekMon0(epochSec: number): number {
  const days = Math.floor(epochSec / DAY);
  return (((days + 3) % 7) + 7) % 7;
}

export function dayIndex(epochSec: number): number {
  return Math.floor(epochSec / DAY);
}
