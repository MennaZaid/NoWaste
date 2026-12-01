// D-135: whether a branch is open now, for the Branches page. Display only: pickups are still checked by the server
// against the opening hours (D-62, D-64).
import type { Branch } from '@/api/client';

/** "HH:MM" now in Cairo, the time zone of the opening hours. */
export function cairoClock(now: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
}

/** Open when the clock is inside the hours; hours that pass midnight (22:00–02:00) are handled too. */
export function isOpenAt(branch: Pick<Branch, 'opensAt' | 'closesAt'>, clock: string): boolean | null {
  const { opensAt, closesAt } = branch;
  if (opensAt === null || closesAt === null) return null;
  return opensAt <= closesAt ? clock >= opensAt && clock < closesAt : clock >= opensAt || clock < closesAt;
}
