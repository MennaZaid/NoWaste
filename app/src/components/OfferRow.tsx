// One offer as a row: photo, name and price (D-65). Used by the consumer map's list and by the AI assistant (D-124),
// so the assistant shows offers exactly like the map. Tapping it opens the product page. In Ramadan mode the map marks
// an offer "Before iftar" or "Before suhoor" (US-45, D-107).
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { RamadanMeal } from '@nowaste/shared';
import type { Offer } from '@/api/client';
import { useLanguage } from '@/i18n/LanguageProvider';
import { listingText } from '@/listings/listingText';
import { colors, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { ListingPhoto } from './ListingPhoto';
import { VendorRatingLine } from './RatingStars';

export function OfferRow({
  token,
  offer,
  onPress,
  testID,
  accessibilityHint,
  highlight = null,
}: {
  token: string;
  offer: Offer;
  onPress: () => void;
  /** Default `offer-<id>`; the assistant gives its own, since one offer can appear in several replies. */
  testID?: string;
  /** Default "Opens the offer". */
  accessibilityHint?: string;
  /** US-45: the meal this offer comes before, in Ramadan mode. */
  highlight?: RamadanMeal | null;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const name = listingText(offer, language).name ?? t('quickPost.title');
  const price = t('listing.egp', { amount: offer.price });
  return (
    <Pressable
      testID={testID ?? `offer-${offer.id}`}
      accessibilityRole="button"
      accessibilityLabel={
        offer.bagsAvailable === 0
          ? t('offers.pair', { first: name, second: t('offers.soldOutLabel') })
          : highlight === null
            ? t('offers.pair', { first: name, second: price })
            : t('ramadan.rowLabel', { name, price, meal: t(`ramadan.before.${highlight}`) })
      }
      accessibilityHint={accessibilityHint ?? t('offers.openHint')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        highlight !== null && styles.rowRamadan,
        pressed && styles.rowPressed,
      ]}
    >
      <ListingPhoto
        testID={testID === undefined ? `offer-photo-${offer.id}` : `${testID}-photo`}
        token={token}
        listingId={offer.id}
        source="offer"
        style={styles.thumbnail}
      />
      <View style={styles.rowText}>
        <AppText variant="label">{name}</AppText>
        <AppText color="primary" variant="heading" style={styles.price}>
          {price}
        </AppText>
        {/* US-40 (FR-TGI-02, D-129): the shop's rating, the same on all its offers. */}
        <VendorRatingLine testID={`offer-rating-${offer.id}`} rating={offer.vendorRating} />
        {/* D-122 (US-29): a sold-out offer stays on the list, so the consumer can join its waitlist. */}
        {offer.bagsAvailable === 0 ? (
          <AppText testID={`offer-sold-out-${offer.id}`} variant="caption" color="error">
            {t('offers.soldOutLabel')}
          </AppText>
        ) : null}
        {highlight !== null ? (
          <AppText testID={`offer-ramadan-${offer.id}`} variant="caption" color="primary">
            {'☾ '}
            {t(`ramadan.before.${highlight}`)}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  // US-45: a highlighted offer has a thicker green border (the label says why; colour is not the only cue).
  rowRamadan: {
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: colors.accent,
  },
  rowPressed: {
    backgroundColor: colors.accent,
  },
  // D-134: the mockups' soft orange photo tile.
  thumbnail: {
    width: 84,
    height: 84,
    borderRadius: radius.md,
    backgroundColor: colors.ctaSoft,
  },
  price: {
    fontSize: 19,
  },
  rowText: {
    flex: 1,
    gap: spacing.xs,
  },
});
