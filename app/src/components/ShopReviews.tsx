// US-40 (FR-TGI-02, D-129): the shop's rating and written reviews, newest first, with no customer names. The first
// FIRST_REVIEWS are shown, and "See all reviews" shows the rest. A note says ratings are other customers' opinions
// (never that the food is safe, NFR-05). OfferReviews loads them for the offer page; the vendor's own screen passes
// them in.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RATING_STARS } from '@nowaste/shared';
import { getOfferReviews, type VendorReviews } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { formatDateTime } from '@/listings/formatDateTime';
import { colors, minTouchSize, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { VendorRatingLine } from './RatingStars';

const FIRST_REVIEWS = 3;

export function ShopReviews({
  reviews,
  testID = 'shop-reviews',
}: {
  reviews: VendorReviews;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [all, setAll] = useState(false);
  const shown = all ? reviews.reviews : reviews.reviews.slice(0, FIRST_REVIEWS);
  return (
    <View testID={testID} style={styles.content}>
      <AppText variant="heading" accessibilityRole="header">
        {t('rating.reviewsTitle')}
      </AppText>
      <VendorRatingLine
        testID={`${testID}-average`}
        rating={reviews.average === null ? null : { average: reviews.average, count: reviews.count }}
      />
      {reviews.count > 0 ? (
        <AppText variant="caption" color="textMuted">
          {t('rating.opinionNote')}
        </AppText>
      ) : null}
      {reviews.reviews.length === 0 ? (
        <AppText testID={`${testID}-none`} color="textMuted">
          {t('rating.noReviews')}
        </AppText>
      ) : (
        shown.map((review, index) => (
          <View key={`${review.createdAt}-${String(index)}`} testID={`${testID}-item`} style={styles.review}>
            <AppText
              color="rating"
              accessibilityLabel={t('rating.reviewStarsA11y', {
                stars: localDigits(review.stars, language),
                max: localDigits(RATING_STARS.max, language),
                date: formatDateTime(review.createdAt, language),
              })}
            >
              {`${'★'.repeat(review.stars)}${'☆'.repeat(RATING_STARS.max - review.stars)}`}
            </AppText>
            <AppText>{review.review}</AppText>
            <AppText variant="caption" color="textMuted">
              {formatDateTime(review.createdAt, language)}
            </AppText>
          </View>
        ))
      )}
      {reviews.reviews.length > FIRST_REVIEWS ? (
        <Pressable
          testID={`${testID}-toggle`}
          accessibilityRole="button"
          onPress={() => {
            setAll(!all);
          }}
          style={styles.toggle}
        >
          <AppText variant="label" color="primary">
            {all
              ? t('rating.showLess')
              : t('rating.seeAll', { count: localDigits(reviews.reviews.length, language) })}
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** The offer page's reviews of its shop; nothing is shown while loading fails except a short line. */
export function OfferReviews({ offerId }: { offerId: string }) {
  const { t } = useTranslation();
  const { token, signOut } = useAuth();
  const [reviews, setReviews] = useState<VendorReviews | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    void getOfferReviews(token, offerId).then((result) => {
      if (!active) return;
      if (result.kind === 'ok') setReviews(result.reviews);
      else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [token, offerId, signOut]);

  if (failed) {
    return (
      <AppText testID="shop-reviews-failed" variant="caption" color="textMuted">
        {t('rating.reviewsFailed')}
      </AppText>
    );
  }
  if (reviews === null) return <ActivityIndicator color={colors.primary} />;
  return <ShopReviews reviews={reviews} />;
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.sm,
  },
  review: {
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  toggle: {
    minHeight: minTouchSize,
    justifyContent: 'center',
  },
});
