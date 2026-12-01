// C-27 Data Access: customers flagged for the administrator (US-42, FR-TGI-04, BR-08), decision D-133. A customer is
// flagged when the no-shows in the BR-08 window reach its number, unless an Open flag exists or the newest no-show is
// already covered by an earlier flag (last_no_show_at), so only a new no-show flags again.
import { getPool } from './db.js';

export type FlagStatus = 'Open' | 'No action' | 'Warned' | 'Suspended';

export interface FlagRecord {
  id: string;
  userId: string;
  contact: string;
  noShows: number;
  status: FlagStatus;
  createdAt: Date;
}

/**
 * FR-TGI-04: flags every active customer with at least `noShows` no-shows since `since` who has no Open flag and whose
 * newest no-show no flag covers yet. Returns the new flags.
 */
export async function flagCustomers(since: Date, noShows: number, now: Date): Promise<FlagRecord[]> {
  const result = await getPool().query<FlagRecord>(
    `WITH due AS (
       SELECT n.consumer_id AS user_id, count(*)::int AS no_shows, max(n.created_at) AS last_no_show_at
       FROM no_shows n JOIN users u ON u.id = n.consumer_id
       WHERE u.role = 'consumer' AND u.status = 'Active' AND n.created_at > $1
       GROUP BY n.consumer_id
       HAVING count(*) >= $2
     ), made AS (
       INSERT INTO account_flags (user_id, no_shows, last_no_show_at, created_at)
       SELECT d.user_id, d.no_shows, d.last_no_show_at, $3 FROM due d
       WHERE NOT EXISTS (
         SELECT 1 FROM account_flags f
         WHERE f.user_id = d.user_id AND (f.status = 'Open' OR f.last_no_show_at >= d.last_no_show_at))
       ON CONFLICT (user_id) WHERE status = 'Open' DO NOTHING
       RETURNING id, user_id, no_shows, status, created_at
     )
     SELECT m.id, m.user_id AS "userId", COALESCE(u.email::text, u.phone) AS contact, m.no_shows AS "noShows",
            m.status, m.created_at AS "createdAt"
     FROM made m JOIN users u ON u.id = m.user_id`,
    [since, noShows, now],
  );
  return result.rows;
}

const FLAG_SELECT = `SELECT f.id, f.user_id AS "userId", COALESCE(u.email::text, u.phone) AS contact,
  f.no_shows AS "noShows", f.status, f.created_at AS "createdAt"
  FROM account_flags f JOIN users u ON u.id = f.user_id`;

/** FR-TGI-04: the Open flags, oldest first. */
export async function listOpenFlags(): Promise<FlagRecord[]> {
  const result = await getPool().query<FlagRecord>(
    `${FLAG_SELECT} WHERE f.status = 'Open' ORDER BY f.created_at, f.id`,
  );
  return result.rows;
}

export async function findFlag(id: string): Promise<FlagRecord | undefined> {
  const result = await getPool().query<FlagRecord>(`${FLAG_SELECT} WHERE f.id = $1`, [id]);
  return result.rows[0];
}

/** FR-TGI-04: closes an Open flag with the decision; false when it was not Open. */
export async function closeFlag(
  id: string,
  status: Exclude<FlagStatus, 'Open'>,
  note: string | null,
  adminId: string,
  now: Date,
): Promise<boolean> {
  const result = await getPool().query(
    `UPDATE account_flags SET status = $2, note = $3, reviewed_by = $4, reviewed_at = $5
     WHERE id = $1 AND status = 'Open'`,
    [id, status, note, adminId, now],
  );
  return (result.rowCount ?? 0) > 0;
}
