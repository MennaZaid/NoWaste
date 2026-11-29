// The bag counts of a listing (FR-RES-09, decisions D-101 to D-103), the same words on My listings and the listing's
// Reservations section. D-103: only the parts that are not zero, for example "2 of 3 bags reserved · 1 collected ·
// 1 waiting for pickup", "1 of 2 bags reserved · 1 not collected", or "No bags reserved". Reserved = waiting +
// collected + not collected, so it does not go down after a pickup; a hold that ends without pickup gives its bag back.
import type { TFunction } from 'i18next';
import type { BagCounts, Handover, Listing } from '@/api/client';
import { formatTime } from './formatDateTime';

export function bagCountsText(t: TFunction, counts: BagCounts, total: number): string {
  if (counts.taken === 0) return t('myListings.countsNone');
  const parts = [t('myListings.countsReserved', { taken: counts.taken, total })];
  if (counts.collected > 0) parts.push(t('myListings.countsCollected', { count: counts.collected }));
  if (counts.waiting > 0) parts.push(t('myListings.countsWaiting', { count: counts.waiting }));
  if (counts.notCollected > 0) parts.push(t('myListings.countsNotCollected', { count: counts.notCollected }));
  return parts.join(' · ');
}

/** D-125: a Donation or Compost offer (its bags go to a partner, not to customers). */
export function isPartnerListing(listing: Pick<Listing, 'listingType'>): boolean {
  return listing.listingType === 'Donation' || listing.listingType === 'Compost offer';
}

/**
 * D-125: a published consumer offer that no bag can reach a customer from any more (all sent to charity or Zakat,
 * or all collected, with nobody still to come); the same rule as the map. It needs nothing more from the vendor.
 */
export function isDoneForCustomers(listing: Pick<Listing, 'status' | 'listingType' | 'handover'>): boolean {
  return (
    listing.status !== 'Draft' &&
    listing.listingType === 'Discounted Surplus Bag' &&
    listing.handover?.customersCanGetBag === false
  );
}

/** D-125: the partner line of a Donation or Compost offer, instead of customer reservations. */
export function partnerPickupText(
  t: TFunction,
  listing: Pick<Listing, 'bagsTotal' | 'status' | 'pickupEnd' | 'handover'>,
  language: 'ar' | 'en',
  now: number,
): string {
  const pickup = listing.handover?.partnerPickup ?? null;
  if (pickup?.status === 'Completed') {
    return t('myListings.partnerCollected', { name: pickup.organisationName, count: listing.bagsTotal });
  }
  if (hasEnded(listing, now)) return t('myListings.partnerNotCollected');
  if (pickup === null) return t('myListings.partnerNone');
  return t('myListings.partnerScheduled', {
    name: pickup.organisationName,
    time: formatTime(pickup.pickupTime, language),
  });
}

type SentEntry = Handover['sentToCharity'][number];

/** D-126: how one line ended: done (✓), still to happen (⏳) or did not happen (✗). */
export type LineMark = 'done' | 'pending' | 'failed';

export interface BagLine {
  mark: LineMark;
  text: string;
}

export const MARK: Record<LineMark, string> = { done: '✓', pending: '⏳', failed: '✗' };

/** D-126: a Donation made from one of the vendor's offers; it is shown inside that offer, not as its own card. */
export function isMadeFromOffer(listing: Pick<Listing, 'handover'>): boolean {
  return (listing.handover?.madeFrom ?? null) !== null;
}

function charityLine(t: TFunction, entry: SentEntry, ended: boolean, language: 'ar' | 'en'): BagLine {
  const name = entry.pickup?.organisationName ?? entry.charityName;
  const via =
    entry.how === 'zakat'
      ? t('myListings.viaZakat', { receipt: entry.receiptNumber ?? '' })
      : t('myListings.viaAutomatic');
  const line = (mark: LineMark, main: string, after?: string) => ({
    mark,
    text: `${main} (${via})${after === undefined ? '' : ` · ${after}`}`,
  });
  if (entry.pickup?.status === 'Completed') {
    return line('done', t('myListings.charityCollected', { count: entry.bags, name: name ?? '' }));
  }
  if (ended) {
    const refund =
      entry.how !== 'zakat'
        ? undefined
        : entry.zakatStatus === 'Refunded'
          ? t('myListings.refunded')
          : t('myListings.refundPending');
    const main =
      name === null
        ? t('myListings.charityNotCollectedAny', { count: entry.bags })
        : t('myListings.charityNotCollected', { count: entry.bags, name });
    return line('failed', main, refund);
  }
  if (entry.pickup !== null) {
    return line(
      'pending',
      t('myListings.charityScheduled', {
        count: entry.bags,
        name: entry.pickup.organisationName,
        time: formatTime(entry.pickup.pickupTime, language),
      }),
    );
  }
  return line(
    'pending',
    name === null
      ? t('myListings.charityWaiting', { count: entry.bags })
      : t('myListings.charityWaitingNamed', { count: entry.bags, name }),
  );
}

/**
 * D-126 (option A): the lines of a consumer offer for the bags that went to charities, each saying how it ended, plus
 * the bags still on sale; empty when no bag went to a charity (the customer counts line says everything then).
 */
export function charityLines(
  t: TFunction,
  listing: Pick<Listing, 'status' | 'pickupEnd' | 'bagsAvailable' | 'handover'>,
  language: 'ar' | 'en',
  now: number,
): BagLine[] {
  const sent = listing.handover?.sentToCharity ?? [];
  if (sent.length === 0) return [];
  const ended = hasEnded(listing, now);
  const lines = sent.map((entry) => charityLine(t, entry, ended, language));
  if (!ended && listing.bagsAvailable > 0) {
    lines.unshift({ mark: 'pending', text: t('myListings.stillOnSale', { count: listing.bagsAvailable }) });
  }
  return lines;
}

/** D-126: a charity still has to collect bags of this offer (it stays under Active until then). */
export function hasCharityToCome(
  listing: Pick<Listing, 'status' | 'pickupEnd' | 'handover'>,
  now: number,
): boolean {
  return (
    !hasEnded(listing, now) &&
    (listing.handover?.sentToCharity ?? []).some((entry) => entry.pickup?.status !== 'Completed')
  );
}

/** D-102: a listing whose pickup has ended (Closed, or a Draft whose pickup time has passed). */
export function hasEnded(listing: { status: string; pickupEnd: string }, now: number): boolean {
  return (
    listing.status === 'Closed' || listing.status === 'Cancelled' || Date.parse(listing.pickupEnd) <= now
  );
}

/** D-103: every bag was handed over: nothing left to sell and nobody still to come. */
export function isAllCollected(listing: {
  status: string;
  bagsTotal: number;
  bagsAvailable: number;
  reservations?: BagCounts;
}): boolean {
  const counts = listing.reservations;
  return (
    listing.status !== 'Draft' &&
    counts !== undefined &&
    listing.bagsAvailable === 0 &&
    counts.waiting === 0 &&
    counts.collected >= listing.bagsTotal
  );
}
