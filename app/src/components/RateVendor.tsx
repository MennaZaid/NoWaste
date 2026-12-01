// US-40 (FR-TGI-01, D-129): on a Completed reservation the consumer rates the shop (not the product), once: 1 to 5
// stars and an optional review of at most REVIEW_MAX characters (the shared rules the server also applies). After
// sending, or when already rated, the box shows the rating given; it cannot be changed. Nothing shows for a
// reservation that was not collected.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RATING_STARS, REVIEW_MAX, validateRating } from '@nowaste/shared';
import { rateReservation, type Reservation } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Notice } from './Notice';
import { StarPicker } from './RatingStars';
import { TextField } from './TextField';

type Problem = 'stars' | 'review' | 'failed' | 'alreadyRated';

export function RateVendor({
  reservation,
  onRated,
}: {
  reservation: Reservation;
  onRated: (reservation: Reservation) => void;
}) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { token, signOut } = useAuth();
  const [stars, setStars] = useState<number | null>(null);
  const [review, setReview] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  const [justRated, setJustRated] = useState(false);

  if (reservation.status !== 'Completed') return null;

  const given = reservation.rating ?? null;
  if (given !== null) {
    return (
      <View testID="rating-given" style={styles.box}>
        <AppText variant="label">
          {t('rating.yours', {
            stars: localDigits(given.stars, language),
            max: localDigits(RATING_STARS.max, language),
          })}
        </AppText>
        <AppText color="rating" accessibilityElementsHidden importantForAccessibility="no">
          {'★'.repeat(given.stars)}
        </AppText>
        {given.review !== null ? <AppText testID="rating-given-review">{given.review}</AppText> : null}
        {justRated ? <Notice testID="rating-thanks" tone="info" message={t('rating.thanks')} /> : null}
      </View>
    );
  }

  const length = [...review.trim()].length;

  async function send() {
    if (token === null) return;
    const check = validateRating({ stars, review });
    if (!check.ok) {
      setProblem(check.fields.includes('stars') ? 'stars' : 'review');
      return;
    }
    setBusy(true);
    setProblem(null);
    const result = await rateReservation(token, reservation.id, {
      stars: check.value.stars,
      ...(check.value.review === null ? {} : { review: check.value.review }),
    });
    setBusy(false);
    if (result.kind === 'ok') {
      setJustRated(true);
      onRated({ ...reservation, rating: result.rating });
    } else if (result.kind === 'alreadyRated') setProblem('alreadyRated');
    else if (result.kind === 'invalid') setProblem(result.fields.includes('stars') ? 'stars' : 'review');
    else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
    else setProblem('failed');
  }

  return (
    <View testID="rating-form" style={styles.box}>
      <AppText variant="heading" accessibilityRole="header">
        {t('rating.question', { shop: reservation.listing.shopName })}
      </AppText>
      <AppText color="textMuted">{t('rating.about')}</AppText>
      <StarPicker
        value={stars}
        onChange={(value) => {
          setStars(value);
          if (problem === 'stars') setProblem(null);
        }}
      />
      {problem === 'stars' ? (
        <AppText testID="rating-stars-error" color="error">
          {t('rating.chooseStars')}
        </AppText>
      ) : null}
      <TextField
        testID="rating-review"
        label={t('rating.reviewLabel')}
        placeholder={t('rating.reviewPlaceholder')}
        value={review}
        onChangeText={(text) => {
          setReview(text);
          if (problem === 'review') setProblem(null);
        }}
        error={problem === 'review' ? t('rating.reviewTooLong', { max: REVIEW_MAX }) : undefined}
        multiline
        below={
          <AppText variant="caption" color={length > REVIEW_MAX ? 'error' : 'textMuted'}>
            {t('rating.reviewCount', {
              count: localDigits(length, language),
              max: localDigits(REVIEW_MAX, language),
            })}
          </AppText>
        }
      />
      <AppText variant="caption" color="textMuted">
        {t('rating.once')}
      </AppText>
      {problem === 'failed' || problem === 'alreadyRated' ? (
        <Notice
          testID="rating-problem"
          tone="error"
          message={t(problem === 'failed' ? 'rating.failed' : 'rating.alreadyRated')}
        />
      ) : null}
      <Button
        testID="rating-send"
        label={t('rating.send')}
        busy={busy}
        onPress={() => {
          void send();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
});
