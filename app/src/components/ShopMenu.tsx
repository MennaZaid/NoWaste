// D-135 (Maryam, 2026-12-01): the vendor's Shop tab like the mockup: the shop's name and rating at the top, then the
// Shop rows (Branches with their count, Opening hours with the hours, Ratings and reviews, Impact) and
// Notifications. It only reads GET /vendors/me and GET /vendors/me/ratings and opens screens that already exist.
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getMyShopRatings, getShop, type Shop, type VendorReviews } from '@/api/client';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { cardShadow, colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { MenuGroup, MenuRow } from './MenuRow';
import { VendorRatingLine } from './RatingStars';

export function ShopMenu({ token }: { token: string }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [ratings, setRatings] = useState<VendorReviews | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Read only; a failure leaves the rows without their values.
      Promise.resolve()
        .then(() => getShop(token))
        .then((result) => {
          if (active && result.kind === 'ok') setShop(result.shop);
        })
        .catch(() => undefined);
      Promise.resolve()
        .then(() => getMyShopRatings(token))
        .then((result) => {
          if (active && result.kind === 'ok') setRatings(result.reviews);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [token]),
  );

  const hours =
    shop !== null && shop.opensAt !== null && shop.closesAt !== null
      ? localDigits(`${shop.opensAt}–${shop.closesAt}`, language)
      : undefined;
  const go = (href: string) => () => {
    router.push(href as Href);
  };

  return (
    <>
      {shop !== null ? (
        <View testID="shop-header" style={styles.header}>
          <View style={styles.tile}>
            <Icon name="store" size={30} color="cta" />
          </View>
          <View style={styles.headerText}>
            <AppText variant="heading" accessibilityRole="header">
              {shop.shopName}
            </AppText>
            <VendorRatingLine
              rating={
                ratings !== null && ratings.average !== null
                  ? { average: ratings.average, count: ratings.count }
                  : null
              }
            />
          </View>
        </View>
      ) : null}
      <MenuGroup title={t('shopMenu.shopSection')}>
        <MenuRow
          testID="shop-menu-branches"
          icon="mapPin"
          label={t('shopMenu.branches')}
          value={shop === null ? undefined : localDigits(shop.branches.length, language)}
          onPress={go('/vendor/branches')}
        />
        <MenuRow
          testID="shop-menu-hours"
          icon="clock"
          label={t('shopMenu.hours')}
          value={hours}
          onPress={go('/vendor/hours')}
        />
        <MenuRow
          testID="shop-menu-ratings"
          icon="star"
          label={t('vendorHome.myRatings')}
          onPress={go('/vendor/ratings')}
        />
        <MenuRow
          testID="shop-menu-impact"
          icon="barChart"
          label={t('profile.impact')}
          onPress={go('/impact')}
        />
        <MenuRow
          testID="shop-menu-notifications"
          icon="bell"
          label={t('notifications.title')}
          onPress={go('/notifications')}
        />
      </MenuGroup>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  tile: {
    width: 56,
    height: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ctaSoft,
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
});
