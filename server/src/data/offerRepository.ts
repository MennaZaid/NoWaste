// C-27 Data Access: offers a consumer can buy now (FR-RES-01, decision D-65). An offer is an Active Discounted Surplus
// Bag of an Approved vendor with bags left whose pickup has not ended. Distances are worked out by PostGIS (SDD 2.2),
// in metres, between the listing's pickup location (its branch) and the consumer.
import { getPool } from './db.js';

export interface OfferRecord {
  id: string;
  vendorId: string;
  photoKey: string;
  foodType: string | null;
  foodCategory: string | null;
  nameAr: string | null;
  nameEn: string | null;
  descriptionAr: string | null;
  descriptionEn: string | null;
  sourceLanguage: 'ar' | 'en' | null;
  isQuickPost: boolean;
  bagsAvailable: number;
  originalValue: number | null;
  price: number;
  /** US-16 (FR-LST-07): the estimated kcal per bag, or null. */
  calorieMin: number | null;
  calorieMax: number | null;
  pickupStart: Date;
  pickupEnd: Date;
  perishabilityCategory: string | null;
  branchId: string | null;
  shopName: string;
  /** The branch name, or the shop name for a listing made before branches (D-64). */
  branchName: string;
  address: string;
  latitude: number;
  longitude: number;
  /** null when no consumer location was given (the product page). */
  distanceMeters: number | null;
  /** FR-TGI-02 (D-129): the vendor's average rating (null before the first) and number of ratings. */
  averageRating: number | null;
  ratingCount: number;
}

const OFFER_COLUMNS = `l.id, l.vendor_id AS "vendorId", l.photo_key AS "photoKey", l.food_type AS "foodType",
  l.food_category AS "foodCategory", l.name_ar AS "nameAr", l.name_en AS "nameEn",
  l.description_ar AS "descriptionAr", l.description_en AS "descriptionEn", l.source_language AS "sourceLanguage",
  l.is_quick_post AS "isQuickPost", l.bags_available AS "bagsAvailable",
  l.original_value::float8 AS "originalValue", l.price::float8 AS price,
  l.calorie_min AS "calorieMin", l.calorie_max AS "calorieMax",
  l.pickup_start AS "pickupStart", l.pickup_end AS "pickupEnd", l.perishability_category AS "perishabilityCategory",
  b.id AS "branchId", v.shop_name AS "shopName", COALESCE(b.name, v.shop_name) AS "branchName",
  COALESCE(b.address, v.address) AS address,
  ST_Y(l.location::geometry) AS latitude, ST_X(l.location::geometry) AS longitude,
  v.average_rating::float8 AS "averageRating", v.rating_count AS "ratingCount"`;

const OFFER_FROM = `FROM listings l
  JOIN users u ON u.id = l.vendor_id
  JOIN vendor_profiles v ON v.user_id = l.vendor_id
  LEFT JOIN vendor_branches b ON b.id = l.branch_id`;

// What a consumer may buy now ($1 = the time now).
/**
 * D-125: a bag of listing `l` can still reach a customer: bags left, a customer reservation that could still free one
 * (Pending payment, Held or Confirmed), or a bag set aside for a waiting customer (waitlist Offered). The map and the
 * vendor's listing views use this one rule.
 */
export const CUSTOMERS_CAN_GET_BAG = `(l.bags_available > 0
  OR EXISTS (SELECT 1 FROM reservations r
             WHERE r.listing_id = l.id AND r.status IN ('Pending payment', 'Held', 'Confirmed'))
  OR EXISTS (SELECT 1 FROM waitlist_entries w WHERE w.listing_id = l.id AND w.status = 'Offered'))`;

// D-122 (US-29, SRS 4.4 "Sold out"): a Fully reserved offer is shown too (bagsAvailable 0), so the consumer can join
// its waitlist; it comes after the offers that still have bags. D-125: only while a bag can still come back; an offer
// whose bags all went to charity or Zakat, or were all collected, is no longer shown.
const OFFER_WHERE = `l.status IN ('Active', 'Fully reserved') AND l.listing_type = 'Discounted Surplus Bag'
  AND NOT l.unfit_for_people AND l.pickup_end > $1 AND u.status = 'Approved' AND ${CUSTOMERS_CAN_GET_BAG}`;

/**
 * The offers within `radiusMeters` of the consumer: Highly perishable first (FR-RTE-08), then the nearest, and at
 * the same distance the one whose pickup ends sooner (FR-RTE-09). D-87: optionally only offers priced at or below
 * `maxPrice` and whose pickup starts by `pickupBy` (null = no filter); D-124: optionally only one `foodCategory`.
 */
export async function findOffersNear(
  point: { latitude: number; longitude: number },
  radiusMeters: number,
  now: Date,
  filters: {
    maxPrice: number | null;
    pickupBy: string | null;
    foodCategory?: string | null;
    /** D-127: part of the offer's name or food type, in any case (Arabic or English). */
    name?: string | null;
    /** D-129: only vendors whose average rating is at least this (a vendor with no rating yet is left out). */
    minRating?: number | null;
  } = {
    maxPrice: null,
    pickupBy: null,
  },
): Promise<OfferRecord[]> {
  const result = await getPool().query<OfferRecord>(
    `WITH here AS (SELECT ST_SetSRID(ST_MakePoint($3, $2), 4326)::geography AS g)
     SELECT ${OFFER_COLUMNS}, ST_Distance(l.location, here.g) AS "distanceMeters"
     ${OFFER_FROM} CROSS JOIN here
     WHERE ${OFFER_WHERE} AND ST_DWithin(l.location, here.g, $4)
       AND ($5::numeric IS NULL OR l.price <= $5::numeric)
       AND ($6::timestamptz IS NULL OR l.pickup_start <= $6::timestamptz)
       AND ($7::text IS NULL OR l.food_category::text = $7::text)
       AND ($8::text IS NULL OR l.name_en ILIKE $8 OR l.name_ar ILIKE $8 OR l.food_type ILIKE $8)
       AND ($9::numeric IS NULL OR v.average_rating >= $9::numeric)
     ORDER BY (l.bags_available = 0), (l.perishability_category = 'Highly perishable') DESC, "distanceMeters",
       l.pickup_end, l.id`,
    [
      now,
      point.latitude,
      point.longitude,
      radiusMeters,
      filters.maxPrice,
      filters.pickupBy,
      filters.foodCategory ?? null,
      // The name is matched as plain text: \, % and _ are escaped for ILIKE.
      filters.name == null ? null : `%${filters.name.replace(/[\\%_]/g, (c) => `\\${c}`)}%`,
      filters.minRating ?? null,
    ],
  );
  return result.rows;
}

/** One offer by id, or undefined when it is not (or no longer) an offer. */
export async function findOffer(id: string, now: Date): Promise<OfferRecord | undefined> {
  const result = await getPool().query<OfferRecord>(
    `SELECT ${OFFER_COLUMNS}, NULL::float8 AS "distanceMeters" ${OFFER_FROM} WHERE ${OFFER_WHERE} AND l.id = $2`,
    [now, id],
  );
  return result.rows[0];
}
