// US-40 (FR-TGI-02, D-129): the vendor sees its own shop's rating (average and number of ratings) and what customers
// wrote, newest first, with no customer names. Read only.
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getMyShopRatings, type VendorReviews } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { ShopReviews } from '@/components/ShopReviews';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, spacing } from '@/theme';

export default function MyShopRatingsScreen() {
  const { t } = useTranslation();
  const { direction } = useLanguage();
  const { token, signOut } = useAuth();
  const [reviews, setReviews] = useState<VendorReviews | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    void getMyShopRatings(token).then((result) => {
      if (!active) return;
      if (result.kind === 'ok') setReviews(result.reviews);
      else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
      else setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [token, signOut]);

  if (token === null) return <Redirect href="/" />;

  return (
    <Screen scroll>
      <View testID="my-ratings" style={[styles.content, { direction }]}>
        {failed ? <Notice testID="my-ratings-failed" tone="error" message={t('rating.myFailed')} /> : null}
        {reviews === null ? (
          failed ? null : (
            <ActivityIndicator color={colors.primary} />
          )
        ) : reviews.count === 0 ? (
          <AppText testID="my-ratings-empty" color="textMuted">
            {t('rating.myEmpty')}
          </AppText>
        ) : (
          <ShopReviews testID="my-ratings-reviews" reviews={reviews} />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
});
