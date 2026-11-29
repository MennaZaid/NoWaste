// C-15 Rating & No-show Service, IRating (SDD 3.2.1): ratings and reviews of vendors (US-40, FR-TGI-01, FR-TGI-02),
// decision D-129. The consumer rates the vendor, not the product: 1 to 5 stars and an optional review (the shared
// rules), once for each of their Completed reservations. The vendor's average and its written reviews are shown on
// its offers and to the vendor. Reviews never carry who wrote them.
import { validateRating } from '@nowaste/shared';
import { clock } from '../../domain/clock.js';
import { SrsError } from '../../domain/errors.js';
import { findVendorRating, listVendorReviews, saveRating } from '../../data/ratingRepository.js';
import { findOffer } from '../../data/offerRepository.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The most reviews sent at once (newest first). */
const REVIEWS_LIMIT = 50;

const notFound = () => new SrsError(404, { error: 'not_found' });

/** FR-TGI-02: the average, rounded to one decimal, or null when there is no rating yet. */
export function roundedAverage(average: number | null): number | null {
  return average === null ? null : Math.round(average * 10) / 10;
}

export interface RatingView {
  stars: number;
  review: string | null;
  createdAt: string;
}

/**
 * POST /reservations/:id/rating {stars, review?}: 201 the rating. 400 invalid_input (fields), 404 not_found (not the
 * consumer's), 409 not_completed or already_rated (FR-TGI-01: once for each Completed reservation).
 */
export async function rateReservation(
  consumerId: string,
  reservationId: string,
  body: unknown,
): Promise<RatingView> {
  if (!UUID.test(reservationId)) throw notFound();
  const rating = validateRating(body);
  if (!rating.ok) throw new SrsError(400, { error: 'invalid_input', fields: rating.fields });
  const outcome = await saveRating(reservationId, consumerId, rating.value, clock.now());
  if (outcome.kind === 'notFound') throw notFound();
  if (outcome.kind === 'notCompleted') throw new SrsError(409, { error: 'not_completed' });
  if (outcome.kind === 'alreadyRated') throw new SrsError(409, { error: 'already_rated' });
  return { ...rating.value, createdAt: outcome.createdAt.toISOString() };
}

export interface VendorRatingSummary {
  average: number | null;
  count: number;
  reviews: { stars: number; review: string; createdAt: string }[];
}

async function summaryOf(vendorId: string): Promise<VendorRatingSummary> {
  const rating = await findVendorRating(vendorId);
  const reviews = await listVendorReviews(vendorId, REVIEWS_LIMIT);
  return {
    average: roundedAverage(rating.average),
    count: rating.count,
    reviews: reviews.map((r) => ({ stars: r.stars, review: r.review, createdAt: r.createdAt.toISOString() })),
  };
}

/** GET /listings/nearby/:id/reviews: the rating and reviews of the vendor of an offer a consumer can still buy. */
export async function offerReviews(listingId: string): Promise<VendorRatingSummary> {
  const offer = UUID.test(listingId) ? await findOffer(listingId, clock.now()) : undefined;
  if (offer === undefined) throw notFound();
  return summaryOf(offer.vendorId);
}

/** GET /vendors/me/ratings (D-129): the vendor's own average and reviews. */
export function myShopRatings(vendorId: string): Promise<VendorRatingSummary> {
  return summaryOf(vendorId);
}
