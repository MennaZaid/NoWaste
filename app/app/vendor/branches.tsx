// D-135 (Maryam, 2026-12-01): the vendor's branches like the mockup: each branch with its address, whether it is open
// now (Cairo time, from its opening hours, D-62 and D-64) and its hours. Edit and Add a branch open the existing
// Opening hours screen (app/vendor/hours.tsx), where hours are changed and branches added; nothing is saved here.
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getShop, type Branch } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { localDigits } from '@/i18n/digits';
import { cairoClock, isOpenAt } from '@/listings/openNow';
import { useLanguage } from '@/i18n/LanguageProvider';
import { cardShadow, colors, radius, spacing } from '@/theme';

type Load = { kind: 'loading' } | { kind: 'ok'; branches: Branch[] } | { kind: 'failed' };

export default function BranchesScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const router = useRouter();
  const { token, signOut } = useAuth();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });

  useFocusEffect(
    useCallback(() => {
      if (token === null) return;
      let active = true;
      void getShop(token).then((result) => {
        if (!active) return;
        if (result.kind === 'ok') setLoad({ kind: 'ok', branches: result.shop.branches });
        else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
        else setLoad({ kind: 'failed' });
      });
      return () => {
        active = false;
      };
    }, [token, signOut]),
  );

  const openHours = () => {
    router.push('/vendor/hours' as Href);
  };
  const [clock] = useState(() => cairoClock(new Date()));

  return (
    <Screen scroll>
      <View testID="vendor-branches" style={[styles.content, { direction }]}>
        <AppText color="textMuted">{t('branchList.intro')}</AppText>
        {load.kind === 'loading' ? <ActivityIndicator color={colors.primary} /> : null}
        {load.kind === 'failed' ? <Notice tone="error" message={t('branchList.loadFailed')} /> : null}
        {load.kind === 'ok'
          ? load.branches.map((branch) => {
              const open = isOpenAt(branch, clock);
              return (
                <View key={branch.id} testID={`branch-${branch.id}`} style={styles.card}>
                  <View style={styles.row}>
                    <View style={styles.tile}>
                      <Icon name="store" size={22} color="cta" />
                    </View>
                    <View style={styles.texts}>
                      <AppText variant="label">{branch.name}</AppText>
                      <AppText variant="caption" color="textMuted">
                        {branch.address}
                      </AppText>
                    </View>
                    {open !== null ? (
                      <View style={[styles.pill, open ? styles.pillOpen : styles.pillClosed]}>
                        <AppText variant="caption" color={open ? 'primary' : 'textMuted'}>
                          {t(open ? 'branchList.openNow' : 'branchList.closed')}
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                  <View style={[styles.row, styles.footer]}>
                    <Icon name="clock" size={18} />
                    <AppText style={styles.texts}>
                      {branch.opensAt !== null && branch.closesAt !== null
                        ? t('branchList.everyDay', {
                            hours: localDigits(`${branch.opensAt} – ${branch.closesAt}`, language),
                          })
                        : t('branchList.noHours')}
                    </AppText>
                    <Button
                      testID={`branch-edit-${branch.id}`}
                      variant="link"
                      label={t('branchList.edit')}
                      onPress={openHours}
                    />
                  </View>
                </View>
              );
            })
          : null}
        <Button testID="branches-add" variant="secondary" label={t('branchList.add')} onPress={openHours} />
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ctaSoft,
  },
  texts: {
    flex: 1,
  },
  pill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  pillOpen: {
    backgroundColor: colors.accent,
  },
  pillClosed: {
    backgroundColor: colors.disabled,
  },
});
