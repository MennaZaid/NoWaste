// US-40 Ratings (FR-TGI-01, FR-TGI-02, D-129). StarPicker: five large stars to choose 1 to 5 (each is a button of at
// least the touch size, read as "4 out of 5 stars", selected or not). VendorRatingLine: the shop's average and number
// of ratings, "★ 4.3 (12)", or "New: no ratings yet"; the same on every offer of the shop. The stars sit in a row that
// follows the reading direction, so in Arabic the first star is on the right (NFR-06).
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RATING_STARS } from '@nowaste/shared';
import type { VendorRating } from '@/api/client';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, minTouchSize } from '@/theme';
import { AppText } from './AppText';

const STAR_VALUES = Array.from(
  { length: RATING_STARS.max - RATING_STARS.min + 1 },
  (_, index) => RATING_STARS.min + index,
);

export function StarPicker({
  value,
  onChange,
  testID = 'rating-stars',
}: {
  value: number | null;
  onChange: (stars: number) => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  return (
    <View testID={testID} style={styles.picker} accessibilityRole="radiogroup">
      {STAR_VALUES.map((stars) => {
        const on = value !== null && stars <= value;
        return (
          <Pressable
            key={stars}
            testID={`${testID}-${String(stars)}`}
            accessibilityRole="radio"
            accessibilityLabel={t('rating.starA11y', {
              stars: localDigits(stars, language),
              max: localDigits(RATING_STARS.max, language),
            })}
            accessibilityState={{ selected: value === stars }}
            onPress={() => {
              onChange(stars);
            }}
            style={styles.star}
          >
            <AppText variant="title" style={on ? styles.starOn : styles.starOff}>
              {on ? '★' : '☆'}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** "★ 4.3 (12)" or "New: no ratings yet" (FR-TGI-02). */
export function VendorRatingLine({
  rating,
  testID,
}: {
  rating: VendorRating | null | undefined;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  if (rating === null || rating === undefined) {
    return (
      <AppText testID={testID} variant="caption" color="textMuted">
        {t('rating.new')}
      </AppText>
    );
  }
  const average = localDigits(rating.average.toFixed(1), language);
  const count = localDigits(rating.count, language);
  return (
    <AppText
      testID={testID}
      variant="caption"
      style={styles.average}
      accessibilityLabel={t('rating.averageA11y', {
        average,
        count,
        max: localDigits(RATING_STARS.max, language),
      })}
    >
      {t('rating.average', { average, count })}
    </AppText>
  );
}

const styles = StyleSheet.create({
  picker: {
    flexDirection: 'row',
    gap: 4,
  },
  star: {
    minWidth: minTouchSize,
    minHeight: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starOn: {
    color: colors.rating,
  },
  starOff: {
    color: colors.textMuted,
  },
  average: {
    color: colors.rating,
    fontWeight: '600',
  },
});
