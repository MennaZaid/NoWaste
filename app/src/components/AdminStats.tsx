// D-135 (Maryam, 2026-12-01): the top of the administrator's Review tab like the mockup: three count cards (Pending
// applications, approved Vendors, approved Partners) and the green Ramadan times banner with Update. Read only: the
// counts come from GET /admin/applications?status=Pending and GET /admin/accounts, the times from GET /ramadan.
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getModeratedAccounts, getRamadan, listApplications, type RamadanView } from '@/api/client';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { cardShadow, colors, radius, spacing } from '@/theme';
import { AppText } from './AppText';
import { Icon } from './Icon';

type Counts = { pending: number | null; vendors: number | null; partners: number | null };

export function AdminStats({ token }: { token: string }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const router = useRouter();
  const [counts, setCounts] = useState<Counts>({ pending: null, vendors: null, partners: null });
  const [ramadan, setRamadan] = useState<RamadanView | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Each read on its own; one that fails leaves its card showing a dash.
      Promise.resolve()
        .then(() => listApplications(token, 'Pending'))
        .then((result) => {
          if (active && result.kind === 'ok') {
            setCounts((c) => ({ ...c, pending: result.applications.length }));
          }
        })
        .catch(() => undefined);
      Promise.resolve()
        .then(() => getModeratedAccounts(token))
        .then((result) => {
          if (!active || result.kind !== 'ok') return;
          const approved = result.accounts.filter((a) => a.status === 'Approved');
          setCounts((c) => ({
            ...c,
            vendors: approved.filter((a) => a.role === 'vendor').length,
            partners: approved.filter((a) => a.role !== 'vendor' && a.role !== 'consumer').length,
          }));
        })
        .catch(() => undefined);
      Promise.resolve()
        .then(() => getRamadan(token))
        .then((result) => {
          if (active && result.kind === 'ok') setRamadan(result.ramadan);
        })
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [token]),
  );

  const cards: { key: keyof Counts; label: string }[] = [
    { key: 'pending', label: t('adminStats.pending') },
    { key: 'vendors', label: t('adminStats.vendors') },
    { key: 'partners', label: t('adminStats.partners') },
  ];

  return (
    <View style={styles.content}>
      <View style={styles.cards}>
        {cards.map((card) => {
          const value = counts[card.key];
          return (
            <View key={card.key} testID={`admin-stat-${card.key}`} style={styles.card}>
              <AppText variant="caption" color="textMuted">
                {card.label}
              </AppText>
              <AppText variant="title">{value === null ? '–' : localDigits(value, language)}</AppText>
            </View>
          );
        })}
      </View>
      <Pressable
        testID="admin-ramadan-banner"
        accessibilityRole="button"
        accessibilityHint={t('adminStats.ramadanHint')}
        onPress={() => {
          router.push('/admin/ramadan');
        }}
        style={({ pressed }) => [styles.banner, pressed && styles.bannerPressed]}
      >
        <Icon name="moon" size={30} color="onPrimary" />
        <View style={styles.bannerText}>
          <AppText variant="label" color="onPrimary">
            {t('ramadan.adminOpen')}
          </AppText>
          <AppText variant="caption" color="onPrimaryMuted">
            {ramadan !== null && ramadan.set
              ? t('adminStats.ramadanTimes', {
                  iftar: localDigits(ramadan.iftar, language),
                  suhoor: localDigits(ramadan.suhoor, language),
                })
              : t('adminStats.ramadanNotSet')}
          </AppText>
        </View>
        <View style={styles.update}>
          <AppText variant="caption" color="onCta">
            {t('adminStats.update')}
          </AppText>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
  cards: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  card: {
    flex: 1,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
  },
  bannerPressed: {
    backgroundColor: colors.primaryPressed,
  },
  bannerText: {
    flex: 1,
    gap: 2,
  },
  update: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    backgroundColor: colors.cta,
  },
});
