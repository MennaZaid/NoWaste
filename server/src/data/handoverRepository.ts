// D-125: where the bags of the vendor's listings went, for My listings and the listing page. A consumer listing's bags
// can move to a Donation automatically (D-112, `auto_from_listing_id`) or as Zakat (D-113, `zakat_donations`); a
// Donation or Compost offer has at most one Accepted or Completed partner pickup (D-109). D-126 (option A): each
// Donation made from an offer carries its charity, its pickup and, for Zakat, the receipt status, so the offer's card
// can say how it ended. SQL only.
import { getPool } from './db.js';
import { CUSTOMERS_CAN_GET_BAG } from './offerRepository.js';

export type HandoverHow = 'automatic' | 'zakat';

export interface PartnerPickupRecord {
  organisationName: string;
  status: 'Accepted' | 'Completed';
  pickupTime: Date;
}

export interface SentToCharityRecord {
  donationListingId: string;
  bags: number;
  how: HandoverHow;
  receiptNumber: string | null;
  /** Zakat only: Paid (waiting for the charity), Delivered or Refunded. */
  zakatStatus: 'Paid' | 'Delivered' | 'Refunded' | null;
  /** The charity: the one the customer chose (Zakat) or the one that accepted (automatic); null if none yet. */
  charityName: string | null;
  /** The charity's pickup of that Donation, once accepted. */
  pickup: PartnerPickupRecord | null;
}

export interface HandoverRecord {
  /** D-125: a consumer listing still open to customers (the map's rule); always false for other listing types. */
  customersCanGetBag: boolean;
  sentToCharity: SentToCharityRecord[];
  madeFrom: { listingId: string; how: HandoverHow; receiptNumber: string | null } | null;
  partnerPickup: PartnerPickupRecord | null;
}

interface LinkRow {
  sourceId: string;
  donationId: string;
  bags: number;
  how: HandoverHow;
  receiptNumber: string | null;
  zakatStatus: 'Paid' | 'Delivered' | 'Refunded' | null;
  chosenCharity: string | null;
}

/** The handover of each listing in `listingIds` (every id gets an entry). */
export async function findHandovers(listingIds: string[], now: Date): Promise<Map<string, HandoverRecord>> {
  const handovers = new Map<string, HandoverRecord>(
    listingIds.map((id) => [
      id,
      { customersCanGetBag: false, sentToCharity: [], madeFrom: null, partnerPickup: null },
    ]),
  );
  if (listingIds.length === 0) return handovers;

  const open = await getPool().query<{ id: string; open: boolean }>(
    `SELECT l.id, (l.listing_type = 'Discounted Surplus Bag' AND l.status IN ('Active', 'Fully reserved')
                   AND l.pickup_end > $2 AND ${CUSTOMERS_CAN_GET_BAG}) AS open
     FROM listings l WHERE l.id = ANY($1::uuid[])`,
    [listingIds, now],
  );
  for (const row of open.rows) {
    const handover = handovers.get(row.id);
    if (handover !== undefined) handover.customersCanGetBag = row.open;
  }

  // Both directions: the listing may be the source (consumer offer) or the Donation.
  const links = await getPool().query<LinkRow>(
    `SELECT d.auto_from_listing_id AS "sourceId", d.id AS "donationId", d.bags_total AS bags,
            'automatic' AS how, NULL AS "receiptNumber", NULL AS "zakatStatus", NULL AS "chosenCharity",
            d.created_at
     FROM listings d
     WHERE d.auto_from_listing_id IS NOT NULL
       AND (d.auto_from_listing_id = ANY($1::uuid[]) OR d.id = ANY($1::uuid[]))
     UNION ALL
     SELECT z.listing_id, z.donation_listing_id, z.bags, 'zakat', z.receipt_number, z.status,
            cp.organisation_name, z.created_at
     FROM zakat_donations z JOIN partner_profiles cp ON cp.user_id = z.charity_id
     WHERE z.status IN ('Paid', 'Delivered', 'Refunded') AND z.donation_listing_id IS NOT NULL
       AND (z.listing_id = ANY($1::uuid[]) OR z.donation_listing_id = ANY($1::uuid[]))
     ORDER BY created_at`,
    [listingIds],
  );

  const pickupIds = [...new Set([...listingIds, ...links.rows.map((link) => link.donationId)])];
  const pickups = await getPool().query<PartnerPickupRecord & { listingId: string }>(
    `SELECT o.listing_id AS "listingId", pp.organisation_name AS "organisationName", o.status,
            o.pickup_time AS "pickupTime"
     FROM partner_offers o JOIN partner_profiles pp ON pp.user_id = o.partner_id
     WHERE o.listing_id = ANY($1::uuid[]) AND o.status IN ('Accepted', 'Completed')`,
    [pickupIds],
  );
  const pickupOf = new Map<string, PartnerPickupRecord>(
    pickups.rows.map(({ listingId, ...pickup }) => [listingId, pickup]),
  );

  for (const link of links.rows) {
    const pickup = pickupOf.get(link.donationId) ?? null;
    handovers.get(link.sourceId)?.sentToCharity.push({
      donationListingId: link.donationId,
      bags: link.bags,
      how: link.how,
      receiptNumber: link.receiptNumber,
      zakatStatus: link.zakatStatus,
      charityName: link.chosenCharity ?? pickup?.organisationName ?? null,
      pickup,
    });
    const donation = handovers.get(link.donationId);
    if (donation !== undefined) {
      donation.madeFrom = { listingId: link.sourceId, how: link.how, receiptNumber: link.receiptNumber };
    }
  }
  for (const id of listingIds) {
    const handover = handovers.get(id);
    if (handover !== undefined) handover.partnerPickup = pickupOf.get(id) ?? null;
  }
  return handovers;
}
