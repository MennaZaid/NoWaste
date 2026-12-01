// C-27 Data Access: suspending, removing, reinstating and warning accounts (US-08, FR-ACC-08, E-ACC-06), decision
// D-133. A suspension or removal is one transaction: the status changes only from an allowed one, every session ends,
// the open reservations it touches are cancelled (their codes void, card payments marked Refunded when the bank gave
// the money back), a vendor's active listings are hidden (Cancelled) with their partner pickups and waitlists ended,
// a customer's waitlist places are given up (a bag set aside goes back), a partner's accepted pickups are given up,
// Paid Zakat donations that can no longer be collected are marked Refunded, and the action is recorded.
import type { PoolClient } from 'pg';
import { getPool, withTransaction } from './db.js';

export type AccountRole = 'consumer' | 'vendor' | 'charity' | 'composting' | 'other' | 'admin';
export type AccountStatus = 'Active' | 'Pending' | 'Approved' | 'Rejected' | 'Suspended' | 'Removed';

export interface AccountRecord {
  id: string;
  role: AccountRole;
  status: AccountStatus;
  /** The shop or organisation name; null for a customer. */
  name: string | null;
  /** The email, or the phone when there is no email. */
  contact: string;
}

const ACCOUNT_COLUMNS = `u.id, u.role, u.status, COALESCE(v.shop_name, p.organisation_name) AS name,
  COALESCE(u.email::text, u.phone) AS contact`;
const ACCOUNT_FROM = `FROM users u
  LEFT JOIN vendor_profiles v ON v.user_id = u.id
  LEFT JOIN partner_profiles p ON p.user_id = u.id`;

/** FR-ACC-08: approved and suspended vendors and partners, and suspended customers; suspended first, then by name. */
export async function listModeratedAccounts(): Promise<AccountRecord[]> {
  const result = await getPool().query<AccountRecord>(
    `SELECT ${ACCOUNT_COLUMNS} ${ACCOUNT_FROM}
     WHERE (u.role IN ('vendor', 'charity', 'composting', 'other') AND u.status IN ('Approved', 'Suspended'))
        OR (u.role = 'consumer' AND u.status = 'Suspended')
     ORDER BY (u.status = 'Suspended') DESC, COALESCE(v.shop_name, p.organisation_name, u.email::text, u.phone), u.id`,
  );
  return result.rows;
}

/** One account that is not an administrator, or undefined. */
export async function findAccount(userId: string): Promise<AccountRecord | undefined> {
  const result = await getPool().query<AccountRecord>(
    `SELECT ${ACCOUNT_COLUMNS} ${ACCOUNT_FROM} WHERE u.id = $1 AND u.role <> 'admin'`,
    [userId],
  );
  return result.rows[0];
}

/** The active administrators, to be told of flags and reports. */
export async function listAdminIds(): Promise<string[]> {
  const result = await getPool().query<{ id: string }>(
    `SELECT id FROM users WHERE role = 'admin' AND status = 'Active' ORDER BY created_at, id`,
  );
  return result.rows.map((row) => row.id);
}

export interface ReservationToCancel {
  id: string;
  listingId: string;
  consumerId: string;
  /** The approved card payment to refund, or null (no-card). */
  paymentReference: string | null;
  paymentAmount: number | null;
}

export interface ZakatToRefund {
  id: string;
  donationListingId: string;
  reference: string;
  amount: number;
}

/**
 * D-133: what suspending this account touches: the open (Held or Confirmed) reservations on a vendor's listings or of
 * a customer, and the Paid Zakat donations that can no longer be collected (from a vendor's offers, or for a charity).
 */
export async function findSuspensionWork(
  account: Pick<AccountRecord, 'id' | 'role'>,
): Promise<{ reservations: ReservationToCancel[]; zakat: ZakatToRefund[] }> {
  const whose =
    account.role === 'vendor'
      ? 'l.vendor_id = $1'
      : account.role === 'consumer'
        ? 'r.consumer_id = $1'
        : 'r.consumer_id = $1 AND false';
  const reservations = await getPool().query<ReservationToCancel>(
    `SELECT r.id, r.listing_id AS "listingId", r.consumer_id AS "consumerId",
            pay.gateway_reference AS "paymentReference", pay.amount::float8 AS "paymentAmount"
     FROM reservations r
     JOIN listings l ON l.id = r.listing_id
     LEFT JOIN payments pay ON pay.reservation_id = r.id AND pay.status = 'Approved'
     WHERE ${whose} AND r.status IN ('Held', 'Confirmed')
     ORDER BY r.created_at, r.id`,
    [account.id],
  );
  const zakatWhose =
    account.role === 'vendor'
      ? 'd.vendor_id = $1'
      : account.role === 'consumer'
        ? 'z.consumer_id = $1 AND false'
        : 'z.charity_id = $1';
  const zakat = await getPool().query<ZakatToRefund>(
    `SELECT z.id, z.donation_listing_id AS "donationListingId", z.gateway_reference AS reference,
            z.amount::float8 AS amount
     FROM zakat_donations z JOIN listings d ON d.id = z.donation_listing_id
     WHERE ${zakatWhose} AND z.status = 'Paid' AND z.gateway_reference IS NOT NULL
     ORDER BY z.created_at, z.id`,
    [account.id],
  );
  return { reservations: reservations.rows, zakat: zakat.rows };
}

async function giveBagBack(client: PoolClient, listingId: string): Promise<void> {
  await client.query(
    `UPDATE listings SET bags_available = bags_available + 1,
       status = CASE WHEN status = 'Fully reserved' THEN 'Active' ELSE status END
     WHERE id = $1`,
    [listingId],
  );
}

export interface SuspensionInput {
  account: Pick<AccountRecord, 'id' | 'role'>;
  status: 'Suspended' | 'Removed';
  /** The statuses the account may be in for this change. */
  from: AccountStatus[];
  adminId: string;
  note: string | null;
  reservations: ReservationToCancel[];
  /** The reservations whose card payment the bank gave back. */
  refundedReservationIds: Set<string>;
  /** The Zakat donations the bank gave back. */
  refundedZakatIds: string[];
  now: Date;
}

/** D-133: applies a suspension or removal; false when the account was not in an allowed status (nothing changes). */
export async function applySuspension(input: SuspensionInput): Promise<boolean> {
  const { account, now } = input;
  return withTransaction(async (client) => {
    const changed = await client.query(
      `UPDATE users SET status = $2 WHERE id = $1 AND status = ANY($3::text[])`,
      [account.id, input.status, input.from],
    );
    if ((changed.rowCount ?? 0) === 0) return false;
    // E-ACC-06: every session ends; a suspended account is refused on every protected route anyway.
    await client.query(`UPDATE sessions SET ended_at = $2 WHERE user_id = $1 AND ended_at IS NULL`, [
      account.id,
      now,
    ]);

    for (const reservation of input.reservations) {
      const cancelled = await client.query(
        `UPDATE reservations SET status = 'Cancelled', cancelled_at = $2 WHERE id = $1 AND status IN ('Held', 'Confirmed')`,
        [reservation.id, now],
      );
      if ((cancelled.rowCount ?? 0) === 0) continue;
      await client.query(
        `UPDATE pickup_codes SET status = 'Void' WHERE reservation_id = $1 AND status = 'Active'`,
        [reservation.id],
      );
      if (input.refundedReservationIds.has(reservation.id)) {
        await client.query(
          `UPDATE payments SET status = 'Refunded', refunded_at = $2 WHERE reservation_id = $1 AND status = 'Approved'`,
          [reservation.id, now],
        );
      }
      // A customer's bag goes back on sale; a suspended vendor's listings are hidden below.
      if (account.role === 'consumer') await giveBagBack(client, reservation.listingId);
    }

    if (account.role === 'vendor') {
      const hidden = await client.query<{ id: string }>(
        `UPDATE listings SET status = 'Cancelled'
         WHERE vendor_id = $1 AND status IN ('Active', 'Fully reserved') AND pickup_end > $2
         RETURNING id`,
        [account.id, now],
      );
      const ids = hidden.rows.map((row) => row.id);
      if (ids.length > 0) {
        await client.query(
          `UPDATE pickup_codes SET status = 'Void'
           WHERE status = 'Active' AND partner_offer_id IN
             (SELECT id FROM partner_offers WHERE listing_id = ANY($1::uuid[]) AND status = 'Accepted')`,
          [ids],
        );
        await client.query(
          `UPDATE partner_offers SET status = 'Cancelled', cancelled_at = $2
           WHERE listing_id = ANY($1::uuid[]) AND status = 'Accepted'`,
          [ids, now],
        );
        await client.query(
          `UPDATE waitlist_entries SET status = 'Expired'
           WHERE listing_id = ANY($1::uuid[]) AND status IN ('Waiting', 'Offered')`,
          [ids],
        );
      }
    } else if (account.role === 'consumer') {
      const offered = await client.query<{ listingId: string }>(
        `UPDATE waitlist_entries SET status = 'Declined'
         WHERE consumer_id = $1 AND status = 'Offered' RETURNING listing_id AS "listingId"`,
        [account.id],
      );
      for (const row of offered.rows) await giveBagBack(client, row.listingId);
      await client.query(
        `UPDATE waitlist_entries SET status = 'Left' WHERE consumer_id = $1 AND status = 'Waiting'`,
        [account.id],
      );
    } else {
      // A partner: its accepted pickups are given up; the food is offered again while its window is open.
      const given = await client.query<{ id: string; listingId: string }>(
        `UPDATE partner_offers SET status = 'Cancelled', cancelled_at = $2
         WHERE partner_id = $1 AND status = 'Accepted' RETURNING id, listing_id AS "listingId"`,
        [account.id, now],
      );
      for (const offer of given.rows) {
        await client.query(
          `UPDATE pickup_codes SET status = 'Void' WHERE partner_offer_id = $1 AND status = 'Active'`,
          [offer.id],
        );
        await client.query(
          `UPDATE listings SET status = 'Active' WHERE id = $1 AND status = 'Fully reserved' AND pickup_end > $2`,
          [offer.listingId, now],
        );
      }
    }

    for (const id of input.refundedZakatIds) {
      const refunded = await client.query<{ donationListingId: string }>(
        `UPDATE zakat_donations SET status = 'Refunded', refunded_at = $2 WHERE id = $1 AND status = 'Paid'
         RETURNING donation_listing_id AS "donationListingId"`,
        [id, now],
      );
      const donation = refunded.rows[0];
      if (donation !== undefined) {
        await client.query(`UPDATE listings SET status = 'Cancelled' WHERE id = $1 AND status <> 'Closed'`, [
          donation.donationListingId,
        ]);
      }
    }

    await client.query(
      `INSERT INTO account_actions (user_id, admin_id, action, note, created_at) VALUES ($1, $2, $3, $4, $5)`,
      [account.id, input.adminId, input.status, input.note, now],
    );
    return true;
  });
}

/** D-133: lifts a suspension (vendors and partners back to Approved, customers to Active); false when not Suspended. */
export async function applyReinstatement(
  userId: string,
  adminId: string,
  now: Date,
): Promise<AccountStatus | undefined> {
  return withTransaction(async (client) => {
    const result = await client.query<{ status: AccountStatus }>(
      `UPDATE users SET status = CASE WHEN role = 'consumer' THEN 'Active' ELSE 'Approved' END
       WHERE id = $1 AND status = 'Suspended' RETURNING status`,
      [userId],
    );
    const status = result.rows[0]?.status;
    if (status === undefined) return undefined;
    await client.query(
      `INSERT INTO account_actions (user_id, admin_id, action, created_at) VALUES ($1, $2, 'Reinstated', $3)`,
      [userId, adminId, now],
    );
    return status;
  });
}

/** D-133: records a warning (the owner is told by a notification). */
export async function recordWarning(
  userId: string,
  adminId: string,
  note: string | null,
  now: Date,
): Promise<void> {
  await getPool().query(
    `INSERT INTO account_actions (user_id, admin_id, action, note, created_at) VALUES ($1, $2, 'Warned', $3, $4)`,
    [userId, adminId, note, now],
  );
}

/** Why an account is suspended (Maryam, 2026-12-01): from the no-show flag or bad-bag report decided with it. */
export interface SuspensionRecord {
  since: Date;
  /** The administrator's note to the owner, or null. */
  note: string | null;
  cause: 'no_shows' | 'bad_bag' | 'other';
  /** For a no-show flag: the number of missed pickups it counted. */
  noShows: number | null;
}

/**
 * The latest suspension of an account and its cause, or undefined when none was recorded. A flag or report decided
 * as Suspended at or after the suspension is its cause (the decision is saved right after the suspension).
 */
export async function findSuspension(userId: string): Promise<SuspensionRecord | undefined> {
  const result = await getPool().query<{
    since: Date;
    note: string | null;
    flagNoShows: number | null;
    badBag: boolean;
  }>(
    `SELECT a.created_at AS since, a.note,
       (SELECT f.no_shows FROM account_flags f
         WHERE f.user_id = a.user_id AND f.status = 'Suspended' AND f.reviewed_at >= a.created_at
         ORDER BY f.reviewed_at DESC LIMIT 1) AS "flagNoShows",
       EXISTS (SELECT 1 FROM bad_bag_reports b
         WHERE b.vendor_id = a.user_id AND b.status = 'Suspended' AND b.reviewed_at >= a.created_at) AS "badBag"
     FROM account_actions a
     WHERE a.user_id = $1 AND a.action = 'Suspended'
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT 1`,
    [userId],
  );
  const row = result.rows[0];
  if (row === undefined) return undefined;
  const cause = row.flagNoShows !== null ? 'no_shows' : row.badBag ? 'bad_bag' : 'other';
  return { since: row.since, note: row.note, cause, noShows: row.flagNoShows };
}
