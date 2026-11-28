// D-124 (US-36, US-37): the words of the assistant's replies, from the i18n texts in the reading language. The server
// sends only data (offers, times, prices, codes), so every sentence here is fixed text filled in with database values;
// nothing is worded as "the food is safe" (NFR-05).
import type { TFunction } from 'i18next';
import type { AssistantReply, Offer } from '@/api/client';
import { formatDateTime, formatTime } from '@/listings/formatDateTime';
import { listingText } from '@/listings/listingText';

/** Saved on the phone: whether answers are read aloud (FR-AST-02, "when the consumer chooses"). */
export const READ_ALOUD_KEY = 'nowaste.readAloud';

type Language = 'ar' | 'en';

function offerName(offer: Offer, language: Language, t: TFunction): string {
  return listingText(offer, language).name ?? t('quickPost.title');
}

/** The short summary of a reply: shown first and the only part read aloud. */
export function summaryOf(reply: AssistantReply, language: Language, t: TFunction): string {
  switch (reply.kind) {
    case 'results': {
      if (reply.offers.length === 0) return t('assistant.noResults', { km: reply.filters.radiusKm });
      const [first] = reply.offers;
      const found = t('assistant.found', { count: reply.offers.length, km: reply.filters.radiusKm });
      return first === undefined
        ? found
        : `${found} ${t('assistant.first', {
            name: offerName(first, language, t),
            price: t('listing.egp', { amount: first.price }),
          })}`;
    }
    case 'answer': {
      const name = offerName(reply.offer, language, t);
      if (reply.about === 'pickup_end') {
        return t('assistant.answers.pickup_end', {
          name,
          time: formatDateTime(reply.offer.pickupEnd, language),
        });
      }
      if (reply.about === 'price') {
        return t('assistant.answers.price', { name, price: t('listing.egp', { amount: reply.offer.price }) });
      }
      return t('assistant.answers.bags_left', { name, count: reply.offer.bagsAvailable });
    }
    case 'choose':
      return t('assistant.choose');
    case 'needs_offer':
      return t('assistant.needsOffer');
    case 'offer_gone':
      return t('assistant.offerGone');
    case 'reservations':
      if (reply.reservations.length === 0) return t('assistant.noReservations');
      return reply.reservations
        .map((reservation) => {
          const name =
            listingText(
              { ...reservation.listing, descriptionAr: null, descriptionEn: null, foodType: null },
              language,
            ).name ?? t('quickPost.title');
          return reservation.pickupCode === null
            ? t('assistant.codeLater', { name })
            : t('assistant.code', { name, code: reservation.pickupCode });
        })
        .join(' ');
    default:
      return t('assistant.notUnderstood');
  }
}

/** "Bread and baked goods · Up to 50 EGP · By 20:00 · Within 10 km": what the assistant understood. */
export function understood(
  reply: Extract<AssistantReply, { kind: 'results' }>,
  language: Language,
  t: TFunction,
): string {
  const { foodCategory, maxPrice, pickupBy, radiusKm } = reply.filters;
  const parts = [
    ...(foodCategory === null ? [] : [t(`foodCategories.${foodCategory}`)]),
    ...(maxPrice === null
      ? []
      : [t('offers.filters.upTo', { price: t('listing.egp', { amount: maxPrice }) })]),
    ...(pickupBy === null ? [] : [t('offers.filters.by', { time: formatTime(pickupBy, language) })]),
    t('assistant.within', { km: radiusKm }),
  ];
  return t('assistant.understood', { filters: parts.join(' · ') });
}
