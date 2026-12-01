// C-15 Rating & No-show Service, INoShow (SDD 3.2.1): the automatic flag for the administrator (US-42, FR-TGI-04),
// decision D-133. After no-shows are recorded (a hold that ran out, a late cancel: FR-RES-13), a customer who reaches
// the settings row BR-08 number of no-shows within its days is flagged once and the administrators are told. Vendor
// no-show flags (US-41, FR-TGI-03) are not built yet; they will count here too. The administrator's decision is in
// the moderation service (US-08).
import { clock } from '../../domain/clock.js';
import { getSetting } from '../../data/settingsRepository.js';
import { flagCustomers, listOpenFlags, type FlagRecord } from '../../data/flagRepository.js';
import { listAdminIds } from '../../data/moderationRepository.js';
import { notifyAdmins } from '../notification/notificationService.js';

interface FlagRule {
  noShows: number;
  withinDays: number;
}

/** BR-08 from the settings table; throws when the row is missing or not sensible. */
async function flagRule(): Promise<FlagRule> {
  const value = (await getSetting('BR-08'))?.value as
    { no_shows?: unknown; within_days?: unknown } | null | undefined;
  const noShows = value?.no_shows;
  const withinDays = value?.within_days;
  if (typeof noShows !== 'number' || typeof withinDays !== 'number' || noShows < 1 || withinDays <= 0) {
    throw new Error('Settings row BR-08 is missing or invalid');
  }
  return { noShows, withinDays };
}

/** FR-TGI-04: flags the customers who reached BR-08 and tells the administrators; returns how many were flagged. */
export async function flagUnreliableConsumers(now: Date = clock.now()): Promise<number> {
  const rule = await flagRule();
  const since = new Date(now.getTime() - rule.withinDays * 24 * 3_600_000);
  const flags = await flagCustomers(since, rule.noShows, now);
  if (flags.length > 0) {
    const admins = await listAdminIds();
    for (const flag of flags) {
      await notifyAdmins(admins, 'account_flagged', {
        flagId: flag.id,
        userId: flag.userId,
        contact: flag.contact,
        noShows: String(flag.noShows),
      });
    }
  }
  return flags.length;
}

export interface FlagView {
  id: string;
  userId: string;
  contact: string;
  noShows: number;
  status: FlagRecord['status'];
  createdAt: string;
  /** BR-08's window, for the screen: "3 missed pickups in 30 days". */
  withinDays: number;
}

/** GET /admin/flags: the Open flags, oldest first. */
export async function listFlags(): Promise<{ flags: FlagView[] }> {
  const rule = await flagRule();
  return {
    flags: (await listOpenFlags()).map((flag) => ({
      ...flag,
      createdAt: flag.createdAt.toISOString(),
      withinDays: rule.withinDays,
    })),
  };
}
