// One listing in a list (US-15 My listings): photo, name in the reader's language (D-63), status, perishability category and pickup urgency
// (FR-RTE-04, IF-UI-05: how soon to collect, never a statement that the food is safe), pickup end and price.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Listing } from '@/api/client';
import { useLanguage } from '@/i18n/LanguageProvider';
import {
  MARK,
  bagCountsText,
  charityLines,
  hasCharityToCome,
  hasEnded,
  isAllCollected,
  isDoneForCustomers,
  isPartnerListing,
  partnerPickupText,
} from '@/listings/bagCounts';
import { formatDateTime } from '@/listings/formatDateTime';
import { listingText } from '@/listings/listingText';
import { categoryText } from '@/listings/perishabilityText';
import { colors, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { ListingPhoto } from './ListingPhoto';

interface ListingCardProps {
  token: string;
  listing: Listing;
  onPress: () => void;
}

export function ListingCard({ token, listing, onPress }: ListingCardProps) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [now] = useState(() => Date.now());
  const ended = hasEnded(listing, now);
  const text = listingText(listing, language);
  // D-126 (option A): the bags that went to charities, inside the offer's card.
  const charity = charityLines(t, listing, language, now);
  const name = text.name ?? t('quickPost.title');
  // D-102: a Draft whose pickup time has passed can no longer be published.
  const status =
    listing.status === 'Draft' && ended
      ? t('listing.draftEnded')
      : isAllCollected(listing)
        ? t('myListings.allCollected')
        : // D-125: every bag went to a charity or Zakat (or was collected) and nobody is still to come.
          isDoneForCustomers(listing) && !ended && !hasCharityToCome(listing, now)
          ? t('myListings.allHandled')
          : t(`listing.status.${listing.status === 'Fully reserved' ? 'FullyReserved' : listing.status}`);

  return (
    <Pressable
      testID={`my-listing-${listing.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${status}`}
      accessibilityHint={t('myListings.openHint')}
      onPress={onPress}
      style={styles.card}
    >
      <ListingPhoto
        testID={`my-listing-photo-${listing.id}`}
        token={token}
        listingId={listing.id}
        style={styles.thumbnail}
      />
      <View style={styles.text}>
        <AppText variant="label">{name}</AppText>
        <AppText variant="caption" color="textMuted">
          {status}
        </AppText>
        {listing.perishabilityCategory !== null ? (
          <AppText variant="caption" color="primary">
            {categoryText(t, listing.perishabilityCategory)}
          </AppText>
        ) : null}
        <AppText variant="caption">
          {t('myListings.pickupEnds', { time: formatDateTime(listing.pickupEnd, language) })}
        </AppText>
        <AppText variant="caption">{t('listing.egp', { amount: listing.price })}</AppText>
        {/* FR-RES-09 (D-101, D-102): taken, collected, waiting or not collected; D-125: and sent to charity. A
            Donation or Compost offer shows its partner instead, since customers never reserve it. */}
        {listing.status !== 'Draft' && isPartnerListing(listing) ? (
          <AppText testID={`my-listing-partner-${listing.id}`} variant="caption" color="primary">
            {partnerPickupText(t, listing, language, now)}
          </AppText>
        ) : listing.status !== 'Draft' && listing.reservations !== undefined ? (
          <>
            {/* D-126: when every bag went to charities, their lines say it all. */}
            {listing.reservations.taken > 0 || charity.length === 0 ? (
              <AppText testID={`my-listing-reserved-${listing.id}`} variant="caption" color="primary">
                {bagCountsText(t, listing.reservations, listing.bagsTotal)}
              </AppText>
            ) : null}
            {charity.map((line, index) => (
              <AppText
                key={line.text}
                testID={`my-listing-charity-${listing.id}-${String(index)}`}
                variant="caption"
                color={line.mark === 'failed' ? 'error' : 'primary'}
              >
                {`${MARK[line.mark]} ${line.text}`}
              </AppText>
            ))}
          </>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  // D-134: the mockups' soft orange photo tile.
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: radius.md,
    backgroundColor: colors.ctaSoft,
  },
  text: {
    flex: 1,
    gap: 2,
  },
});
