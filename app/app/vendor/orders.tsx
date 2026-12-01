// D-135 (Maryam, 2026-12-01): the vendor's Orders tab, like the mockup. Upcoming: the listings still in their pickup
// time with bags reserved, each with its reservations and the pickup-code box (VendorReservations, US-32, US-33,
// D-101: reservation numbers only, no customer details). Completed: listings with bags handed over. Missed: listings
// with bags not collected (FR-RES-13). Nothing new is worked out here: the counts come from GET /listings, and
// tapping a finished listing opens its page.
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getMyListings, type Listing } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { SegmentedControl } from '@/components/SegmentedControl';
import { VendorReservations } from '@/components/VendorReservations';
import { useLanguage } from '@/i18n/LanguageProvider';
import { bagCountsText, hasEnded } from '@/listings/bagCounts';
import { formatTime } from '@/listings/formatDateTime';
import { listingText } from '@/listings/listingText';
import { cardShadow, colors, radius, spacing } from '@/theme';

type Tab = 'upcoming' | 'completed' | 'missed';
type Load = { kind: 'loading' } | { kind: 'ok'; listings: Listing[] } | { kind: 'failed' };

export default function VendorOrdersScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const router = useRouter();
  const { token, signOut } = useAuth();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [tab, setTab] = useState<Tab>('upcoming');

  useFocusEffect(
    useCallback(() => {
      if (token === null) return;
      let active = true;
      void getMyListings(token).then((result) => {
        if (!active) return;
        if (result.kind === 'ok') setLoad({ kind: 'ok', listings: result.listings });
        else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
        else setLoad({ kind: 'failed' });
      });
      return () => {
        active = false;
      };
    }, [token, signOut]),
  );

  const [now] = useState(() => Date.now());
  const listings = load.kind === 'ok' ? load.listings.filter((l) => l.status !== 'Draft') : [];
  const counts = (l: Listing) => l.reservations ?? { taken: 0, collected: 0, waiting: 0, notCollected: 0 };
  const groups: Record<Tab, Listing[]> = {
    upcoming: listings.filter((l) => !hasEnded(l, now) && counts(l).taken > 0),
    completed: listings.filter((l) => counts(l).collected > 0),
    missed: listings.filter((l) => hasEnded(l, now) && counts(l).notCollected > 0),
  };
  const shown = groups[tab];

  return (
    <Screen scroll>
      <Stack.Screen options={{ title: t('tabs.orders') }} />
      <View testID="vendor-orders" style={[styles.content, { direction }]}>
        <SegmentedControl<Tab>
          options={[
            { value: 'upcoming', label: t('vendorOrders.upcoming', { count: groups.upcoming.length }) },
            { value: 'completed', label: t('vendorOrders.completed') },
            { value: 'missed', label: t('vendorOrders.missed') },
          ]}
          value={tab}
          onChange={setTab}
          accessibilityLabel={t('tabs.orders')}
          compact
        />
        {load.kind === 'loading' ? <ActivityIndicator color={colors.primary} /> : null}
        {load.kind === 'failed' ? <Notice tone="error" message={t('vendorOrders.loadFailed')} /> : null}
        {load.kind === 'ok' && shown.length === 0 ? (
          <AppText testID="vendor-orders-empty" color="textMuted" center>
            {t(`vendorOrders.empty.${tab}`)}
          </AppText>
        ) : null}
        {token !== null
          ? shown.map((listing) => {
              const name = listingText(listing, language).name ?? t('quickPost.title');
              const window = t('vendorOrders.window', {
                start: formatTime(listing.pickupStart, language),
                end: formatTime(listing.pickupEnd, language),
              });
              const header = (
                <View style={styles.cardHeader}>
                  <View style={styles.cardTitles}>
                    <AppText variant="label">{name}</AppText>
                    <AppText variant="caption" color="textMuted">
                      {window}
                    </AppText>
                    <AppText variant="caption" color="primary">
                      {bagCountsText(t, counts(listing), listing.bagsTotal)}
                    </AppText>
                  </View>
                  <Icon name="chevron" size={20} color="textMuted" />
                </View>
              );
              return (
                <View key={listing.id} testID={`vendor-order-${listing.id}`} style={styles.card}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${name}, ${window}`}
                    accessibilityHint={t('myListings.openHint')}
                    onPress={() => {
                      router.push({ pathname: '/listings/[id]', params: { id: listing.id } });
                    }}
                  >
                    {header}
                  </Pressable>
                  {/* US-33: the pickup code is checked right here for the bags still to collect. */}
                  {tab === 'upcoming' ? <VendorReservations token={token} listingId={listing.id} /> : null}
                </View>
              );
            })
          : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  cardTitles: {
    flex: 1,
    gap: 2,
  },
});
