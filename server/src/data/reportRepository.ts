// C-27 Data Access: bad-bag reports (US-48 FR-TGI-09, US-49 FR-TGI-10, SDD 4.2 BadBagReport), decision D-133. One
// report per Completed reservation (unique reservation_id); the administrator decides an Open report once.
import { getPool } from './db.js';

export type ReportStatus = 'Open' | 'No action' | 'Warned' | 'Suspended';

export interface ReportableRecord {
  status: string;
  vendorId: string;
  listingId: string;
  /** When the vendor entered the pickup code (the bag was handed over), or null. */
  handedOverAt: Date | null;
}

/** FR-TGI-09: the reservation of `consumerId` with what a report needs, or undefined when it is not theirs. */
export async function findReportable(
  reservationId: string,
  consumerId: string,
): Promise<ReportableRecord | undefined> {
  const result = await getPool().query<ReportableRecord>(
    `SELECT r.status, l.vendor_id AS "vendorId", l.id AS "listingId",
            (SELECT used_at FROM pickup_codes WHERE reservation_id = r.id AND status = 'Used') AS "handedOverAt"
     FROM reservations r JOIN listings l ON l.id = r.listing_id
     WHERE r.id = $1 AND r.consumer_id = $2`,
    [reservationId, consumerId],
  );
  return result.rows[0];
}

export interface NewReport {
  reservationId: string;
  consumerId: string;
  vendorId: string;
  listingId: string;
  kind: string;
  reason: string;
  photoKey: string | null;
  now: Date;
}

/** FR-TGI-09 (E-TGI-04): saves the report; undefined when the reservation was already reported. */
export async function insertReport(report: NewReport): Promise<{ id: string } | undefined> {
  const result = await getPool().query<{ id: string }>(
    `INSERT INTO bad_bag_reports (reservation_id, consumer_id, vendor_id, listing_id, kind, reason, photo_key, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (reservation_id) DO NOTHING RETURNING id`,
    [
      report.reservationId,
      report.consumerId,
      report.vendorId,
      report.listingId,
      report.kind,
      report.reason,
      report.photoKey,
      report.now,
    ],
  );
  return result.rows[0];
}

export interface ReportRecord {
  id: string;
  kind: string;
  reason: string;
  photoKey: string | null;
  status: ReportStatus;
  createdAt: Date;
  vendorId: string;
  shopName: string;
  listingId: string;
  nameAr: string | null;
  nameEn: string | null;
}

const REPORT_COLUMNS = `b.id, b.kind, b.reason, b.photo_key AS "photoKey", b.status, b.created_at AS "createdAt",
  b.vendor_id AS "vendorId", v.shop_name AS "shopName", b.listing_id AS "listingId",
  l.name_ar AS "nameAr", l.name_en AS "nameEn"`;
const REPORT_FROM = `FROM bad_bag_reports b
  JOIN vendor_profiles v ON v.user_id = b.vendor_id
  JOIN listings l ON l.id = b.listing_id`;

/** FR-TGI-10: the Open reports, oldest first (who reported them is not shown). */
export async function listOpenReports(): Promise<ReportRecord[]> {
  const result = await getPool().query<ReportRecord>(
    `SELECT ${REPORT_COLUMNS} ${REPORT_FROM} WHERE b.status = 'Open' ORDER BY b.created_at, b.id`,
  );
  return result.rows;
}

export async function findReport(id: string): Promise<ReportRecord | undefined> {
  const result = await getPool().query<ReportRecord>(
    `SELECT ${REPORT_COLUMNS} ${REPORT_FROM} WHERE b.id = $1`,
    [id],
  );
  return result.rows[0];
}

/** FR-TGI-10: closes an Open report with the decision; false when it was not Open. */
export async function closeReport(
  id: string,
  status: Exclude<ReportStatus, 'Open'>,
  note: string | null,
  adminId: string,
  now: Date,
): Promise<boolean> {
  const result = await getPool().query(
    `UPDATE bad_bag_reports SET status = $2, note = $3, reviewed_by = $4, reviewed_at = $5
     WHERE id = $1 AND status = 'Open'`,
    [id, status, note, adminId, now],
  );
  return (result.rowCount ?? 0) > 0;
}
