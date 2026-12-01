// C-04 Admin Approval Service, IAdmin suspend(userId) / remove(userId) / reviewReport(reportId, action) (SDD 3.2.1),
// decision D-133 (Maryam, 2026-11-30): US-08 suspend or remove (FR-ACC-08, E-ACC-06), US-49 review bad-bag reports
// (FR-TGI-10) and the review of US-42 flags (FR-TGI-04).
// Suspend (vendors and partners from the accounts list; customers from a flag): access is revoked, a vendor's active
// listings are hidden, the open reservations it touches are cancelled with card payments refunded in full (whatever
// BR-06 says: the customer did nothing wrong) and each customer told, Paid Zakat donations that can no longer be
// collected are refunded, a partner's accepted pickups are given up, and the owner is told with the optional note.
// Reinstate lifts a suspension (hidden listings stay hidden); Remove is final. Warn sends the owner a notification.
import { MODERATION_ACTIONS, validateModerationNote, type ModerationAction } from '@nowaste/shared';
import { clock } from '../../domain/clock.js';
import { SrsError } from '../../domain/errors.js';
import { getSetting } from '../../data/settingsRepository.js';
import {
  applyReinstatement,
  applySuspension,
  findAccount,
  findSuspensionWork,
  listModeratedAccounts,
  recordWarning,
  type AccountRecord,
  type AccountStatus,
  findSuspension,
} from '../../data/moderationRepository.js';
import { closeReport, findReport } from '../../data/reportRepository.js';
import { closeFlag, findFlag } from '../../data/flagRepository.js';
import { refundCard } from '../payment/paymentService.js';
import { notifyAccount, notifyReservationCancelled } from '../notification/notificationService.js';
import { runWaitlist } from '../waitlist/waitlistService.js';
import { reportView, type ReportView } from '../rating-noshow/reportService.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARTNER_ROLES = ['charity', 'composting', 'other'];

const notFound = () => new SrsError(404, { error: 'not_found' });
const notAllowed = (status: string) => new SrsError(409, { error: 'not_allowed', status });

function noteOf(body: unknown): string | null {
  const note = typeof body === 'object' && body !== null ? (body as { note?: unknown }).note : undefined;
  const check = validateModerationNote(note);
  if (!check.ok) throw new SrsError(400, { error: 'invalid_input', fields: ['note'] });
  return check.value;
}

function actionOf(body: unknown): ModerationAction {
  const action =
    typeof body === 'object' && body !== null ? (body as { action?: unknown }).action : undefined;
  if (!MODERATION_ACTIONS.includes(action as ModerationAction)) {
    throw new SrsError(400, { error: 'invalid_input', fields: ['action'] });
  }
  return action as ModerationAction;
}

async function accountOf(userId: string): Promise<AccountRecord> {
  const account = UUID.test(userId) ? await findAccount(userId) : undefined;
  if (account === undefined) throw notFound();
  return account;
}

const isBusiness = (account: AccountRecord) =>
  account.role === 'vendor' || PARTNER_ROLES.includes(account.role);

export interface AccountView {
  id: string;
  role: AccountRecord['role'];
  status: AccountStatus;
  name: string | null;
  contact: string;
}

const view = (account: AccountRecord, status: AccountStatus = account.status): AccountView => ({
  id: account.id,
  role: account.role,
  status,
  name: account.name,
  contact: account.contact,
});

/** GET /admin/accounts: approved and suspended vendors and partners, and suspended customers (FR-ACC-08). */
export async function listAccounts(): Promise<{ accounts: AccountView[] }> {
  return { accounts: (await listModeratedAccounts()).map((account) => view(account)) };
}

/** Suspends or removes `account` (already checked), with the refunds, cancellations and notifications. */
async function takeAway(
  adminId: string,
  account: AccountRecord,
  status: 'Suspended' | 'Removed',
  from: AccountStatus[],
  note: string | null,
): Promise<AccountView> {
  const work = await findSuspensionWork(account);
  const refunded = new Set<string>();
  for (const reservation of work.reservations) {
    if (reservation.paymentReference === null || reservation.paymentAmount === null) continue;
    if (await refundCard(reservation.paymentReference, reservation.paymentAmount))
      refunded.add(reservation.id);
  }
  const refundedZakat: string[] = [];
  for (const donation of work.zakat) {
    if (await refundCard(donation.reference, donation.amount)) refundedZakat.push(donation.id);
  }
  const done = await applySuspension({
    account,
    status,
    from,
    adminId,
    note,
    reservations: work.reservations,
    refundedReservationIds: refunded,
    refundedZakatIds: refundedZakat,
    now: clock.now(),
  });
  if (!done) throw notAllowed((await findAccount(account.id))?.status ?? account.status);
  for (const reservation of work.reservations) await notifyReservationCancelled(reservation.id);
  await notifyAccount(account.id, 'account_suspended', { status, ...(note === null ? {} : { note }) });
  // A suspended customer's bags go back on sale: the people waiting are offered them.
  if (account.role === 'consumer') await runWaitlist(clock.now());
  return view(account, status);
}

/** POST /admin/accounts/:userId/suspend {note?}: an Approved vendor or partner (FR-ACC-08). */
export async function suspendAccount(adminId: string, userId: string, body: unknown): Promise<AccountView> {
  const note = noteOf(body);
  const account = await accountOf(userId);
  if (!isBusiness(account) || account.status !== 'Approved') throw notAllowed(account.status);
  return takeAway(adminId, account, 'Suspended', ['Approved'], note);
}

/** POST /admin/accounts/:userId/remove {note?}: an Approved or Suspended vendor or partner; final (FR-ACC-08). */
export async function removeAccount(adminId: string, userId: string, body: unknown): Promise<AccountView> {
  const note = noteOf(body);
  const account = await accountOf(userId);
  if (!isBusiness(account) || (account.status !== 'Approved' && account.status !== 'Suspended')) {
    throw notAllowed(account.status);
  }
  return takeAway(adminId, account, 'Removed', ['Approved', 'Suspended'], note);
}

/** POST /admin/accounts/:userId/reinstate: lifts a suspension (D-133); a removal cannot be undone. */
export async function reinstateAccount(adminId: string, userId: string): Promise<AccountView> {
  const account = await accountOf(userId);
  if (account.status !== 'Suspended') throw notAllowed(account.status);
  const status = await applyReinstatement(account.id, adminId, clock.now());
  if (status === undefined) throw notAllowed((await findAccount(account.id))?.status ?? account.status);
  await notifyAccount(account.id, 'account_reinstated', {});
  return view(account, status);
}

async function warn(adminId: string, userId: string, about: 'bad_bag' | 'no_shows', note: string | null) {
  await recordWarning(userId, adminId, note, clock.now());
  await notifyAccount(userId, 'account_warned', { about, ...(note === null ? {} : { note }) });
}

const DECIDED = { no_action: 'No action', warn: 'Warned', suspend: 'Suspended' } as const;

/**
 * POST /admin/reports/:id/decide {action, note?} (FR-TGI-10): no action, warn the vendor, or suspend the vendor (an
 * account already suspended or removed stays so). 409 not_allowed when the report was already decided.
 */
export async function decideReport(adminId: string, reportId: string, body: unknown): Promise<ReportView> {
  const action = actionOf(body);
  const note = noteOf(body);
  const report = UUID.test(reportId) ? await findReport(reportId) : undefined;
  if (report === undefined) throw notFound();
  if (report.status !== 'Open') throw notAllowed(report.status);
  if (action === 'warn') await warn(adminId, report.vendorId, 'bad_bag', note);
  if (action === 'suspend') {
    const vendor = await findAccount(report.vendorId);
    if (vendor?.status === 'Approved') await takeAway(adminId, vendor, 'Suspended', ['Approved'], note);
  }
  if (!(await closeReport(report.id, DECIDED[action], note, adminId, clock.now()))) {
    throw notAllowed((await findReport(report.id))?.status ?? report.status);
  }
  return reportView({ ...report, status: DECIDED[action] });
}

/**
 * POST /admin/flags/:id/decide {action, note?} (FR-TGI-04): no action, warn the customer, or suspend the customer.
 * 409 not_allowed when the flag was already decided.
 */
export async function decideFlag(
  adminId: string,
  flagId: string,
  body: unknown,
): Promise<{ id: string; userId: string; status: string }> {
  const action = actionOf(body);
  const note = noteOf(body);
  const flag = UUID.test(flagId) ? await findFlag(flagId) : undefined;
  if (flag === undefined) throw notFound();
  if (flag.status !== 'Open') throw notAllowed(flag.status);
  if (action === 'warn') await warn(adminId, flag.userId, 'no_shows', note);
  if (action === 'suspend') {
    const customer = await findAccount(flag.userId);
    if (customer?.status === 'Active') await takeAway(adminId, customer, 'Suspended', ['Active'], note);
  }
  if (!(await closeFlag(flag.id, DECIDED[action], note, adminId, clock.now()))) {
    throw notAllowed((await findFlag(flag.id))?.status ?? flag.status);
  }
  return { id: flag.id, userId: flag.userId, status: DECIDED[action] };
}

export interface SuspensionView {
  since: string;
  note: string | null;
  cause: 'no_shows' | 'bad_bag' | 'other';
  /** For cause no_shows: the missed pickups counted and the BR-08 days they were counted in. */
  noShows: number | null;
  withinDays: number | null;
}

/**
 * GET /auth/suspension (E-ACC-06, Maryam, 2026-12-01): why the logged-in account is suspended, so the app can tell
 * the owner. 404 not_suspended for an account that is not suspended. Answers only about the caller's own account.
 */
export async function getMySuspension(user: { id: string; status: string }): Promise<SuspensionView> {
  if (user.status !== 'Suspended') throw new SrsError(404, { error: 'not_suspended' });
  const found = await findSuspension(user.id);
  let withinDays: number | null = null;
  if (found?.cause === 'no_shows') {
    const value = (await getSetting('BR-08'))?.value as { within_days?: unknown } | null | undefined;
    withinDays = typeof value?.within_days === 'number' ? value.within_days : null;
  }
  return {
    // A suspension recorded before account_actions existed has no details: shown as a plain suspension.
    since: (found?.since ?? clock.now()).toISOString(),
    note: found?.note ?? null,
    cause: found?.cause ?? 'other',
    noShows: found?.noShows ?? null,
    withinDays,
  };
}
