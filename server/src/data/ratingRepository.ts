// C-27 Data Access: ratings of vendors (US-40, FR-TGI-01, FR-TGI-02, SDD 4.2 Rating), decision D-129. A rating is
// saved in one transaction that locks the reservation row, so a reservation is rated once; the vendor's average and
// number of ratings (vendor_profiles) are updated in the same transaction.
import { getPool, withTransaction } from './db.js';

export type SaveRatingOutcome =
  | { kind: 'notFound' }
  | { kind: 'notCompleted' }
  | { kind: 'alreadyRated' }
  | { kind: 'saved'; createdAt: Date };

/** FR-TGI-01: rates the vendor of `consumerId`'s Completed reservation, once. */
export async function saveRating(
  reservationId: string,
  consumerId: string,
  rating: { stars: number; review: string | null },
  now: Date,
): Promise<SaveRatingOutcome> {
  return withTransaction(async (client) => {
    const found = await client.query<{ status: string; vendorId: string }>(
      `SELECT r.status, l.vendor_id AS "vendorId" FROM reservations r JOIN listings l ON l.id = r.listing_id
       WHERE r.id = $1 AND r.consumer_id = $2
       FOR UPDATE OF r`,
      [reservationId, consumerId],
    );
    const reservation = found.rows[0];
    if (reservation === undefined) return { kind: 'notFound' };
    if (reservation.status !== 'Completed') return { kind: 'notCompleted' };
    const inserted = await client.query(
      `INSERT INTO ratings (reservation_id, vendor_id, stars, review, created_at) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (reservation_id) DO NOTHING`,
      [reservationId, reservation.vendorId, rating.stars, rating.review, now],
    );
    if ((inserted.rowCount ?? 0) === 0) return { kind: 'alreadyRated' };
    await client.query(
      `UPDATE vendor_profiles v SET average_rating = s.average, rating_count = s.count
       FROM (SELECT AVG(stars) AS average, COUNT(*)::int AS count FROM ratings WHERE vendor_id = $1) s
       WHERE v.user_id = $1`,
      [reservation.vendorId],
    );
    return { kind: 'saved', createdAt: now };
  });
}

export interface VendorRatingRecord {
  average: number | null;
  count: number;
}

/** FR-TGI-02: a vendor's average rating and number of ratings. */
export async function findVendorRating(vendorId: string): Promise<VendorRatingRecord> {
  const result = await getPool().query<VendorRatingRecord>(
    `SELECT average_rating::float8 AS average, rating_count AS count FROM vendor_profiles WHERE user_id = $1`,
    [vendorId],
  );
  return result.rows[0] ?? { average: null, count: 0 };
}

export interface ReviewRecord {
  stars: number;
  review: string;
  createdAt: Date;
}

/** FR-TGI-02: a vendor's written reviews, newest first (who wrote them is never read). */
export async function listVendorReviews(vendorId: string, limit: number): Promise<ReviewRecord[]> {
  const result = await getPool().query<ReviewRecord>(
    `SELECT stars, review, created_at AS "createdAt" FROM ratings
     WHERE vendor_id = $1 AND review IS NOT NULL
     ORDER BY created_at DESC, id
     LIMIT $2`,
    [vendorId, limit],
  );
  return result.rows;
}
