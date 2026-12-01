// Edit profile (FR-ACC-06, D-95, asked for by Maryam on 2026-11-14): the language (FR-ACC-09), a password change
// with the US-01 rules (checked here and on the server with the shared validator) and Log out (FR-ACC-04).
// D-134: also the last tab of every role, with that role's menu on top (the customer's reservations, receipts and
// impact; the vendor's hours, ratings and impact; the partner's impact; the administrator's accounts, reports and
// flagged customers). The menu only opens screens that already exist.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, Stack, useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { isValidPassword } from '@nowaste/shared';
import { changePassword } from '@/api/client';
import { roleGroupOf, useAuth } from '@/auth/AuthProvider';
import { MenuGroup, MenuRow } from '@/components/MenuRow';
import type { IconName } from '@/components/Icon';
import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Notice } from '@/components/Notice';
import { PasswordRules } from '@/components/PasswordRules';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useLanguage } from '@/i18n/LanguageProvider';
import { spacing } from '@/theme';

type FieldError = 'currentRequired' | 'wrongCurrent' | 'newPasswordInvalid';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { direction } = useLanguage();
  const { token, user, signOut } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [currentError, setCurrentError] = useState<FieldError | null>(null);
  const [nextError, setNextError] = useState<FieldError | null>(null);
  const [result, setResult] = useState<'saved' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);

  if (token === null) return <Redirect href="/" />;

  async function save() {
    if (token === null) return;
    setResult(null);
    const missingCurrent = current === '';
    const badNext = !isValidPassword(next);
    setCurrentError(missingCurrent ? 'currentRequired' : null);
    setNextError(badNext ? 'newPasswordInvalid' : null);
    if (missingCurrent || badNext) return;
    setBusy(true);
    const answer = await changePassword(token, current, next);
    setBusy(false);
    if (answer.kind === 'ok') {
      setCurrent('');
      setNext('');
      setResult('saved');
    } else if (answer.kind === 'wrongCurrent') setCurrentError('wrongCurrent');
    else if (answer.kind === 'invalidNew') setNextError('newPasswordInvalid');
    else if (answer.kind === 'unauthorized' || answer.kind === 'suspended') void signOut();
    else setResult('failed');
  }

  const group = user === null ? 'consumer' : roleGroupOf(user.role);
  // D-134: the role's menu; each row opens a screen that already exists.
  const menu: { key: string; testID: string; icon: IconName; label: string; href: Href }[] =
    group === 'consumer'
      ? [
          {
            key: 'active',
            testID: 'profile-menu-active',
            icon: 'bag',
            label: t('profile.active'),
            href: '/reservations?scope=active' as Href,
          },
          {
            key: 'past',
            testID: 'profile-menu-past',
            icon: 'clock',
            label: t('profile.past'),
            href: '/reservations?scope=past' as Href,
          },
          {
            key: 'zakat',
            testID: 'profile-menu-zakat',
            icon: 'gift',
            label: t('profile.zakat'),
            href: '/zakat' as Href,
          },
          {
            key: 'impact',
            testID: 'profile-menu-impact',
            icon: 'barChart',
            label: t('profile.impact'),
            href: '/impact' as Href,
          },
        ]
      : group === 'vendor'
        ? [
            {
              key: 'hours',
              testID: 'shop-menu-hours',
              icon: 'clock',
              label: t('vendorHome.openingHours'),
              href: '/vendor/hours' as Href,
            },
            {
              key: 'ratings',
              testID: 'shop-menu-ratings',
              icon: 'star',
              label: t('vendorHome.myRatings'),
              href: '/vendor/ratings' as Href,
            },
            {
              key: 'impact',
              testID: 'shop-menu-impact',
              icon: 'barChart',
              label: t('profile.impact'),
              href: '/impact' as Href,
            },
          ]
        : group === 'admin'
          ? [
              {
                key: 'accounts',
                testID: 'manage-accounts',
                icon: 'users',
                label: t('moderation.accountsOpen'),
                href: '/admin/accounts' as Href,
              },
              {
                key: 'reports',
                testID: 'manage-reports',
                icon: 'alert',
                label: t('moderation.reportsOpen'),
                href: '/admin/reports' as Href,
              },
              {
                key: 'flags',
                testID: 'manage-flags',
                icon: 'flag',
                label: t('moderation.flagsOpen'),
                href: '/admin/flags' as Href,
              },
            ]
          : [
              {
                key: 'impact',
                testID: 'profile-menu-impact',
                icon: 'barChart',
                label: t('profile.impact'),
                href: '/impact' as Href,
              },
            ];
  const title =
    group === 'vendor' ? t('tabs.shop') : group === 'admin' ? t('tabs.manage') : t('tabs.profile');

  return (
    <Screen scroll>
      <Stack.Screen options={{ title }} />
      <View testID="profile-screen" style={[styles.content, { direction }]}>
        <MenuGroup>
          {menu.map((item) => (
            <MenuRow
              key={item.key}
              testID={item.testID}
              icon={item.icon}
              label={item.label}
              onPress={() => {
                router.push(item.href);
              }}
            />
          ))}
        </MenuGroup>
        <View style={styles.section}>
          <AppText variant="label">{t('profile.languageLabel')}</AppText>
          <LanguageSwitch />
        </View>

        <View style={styles.section}>
          <AppText variant="heading" accessibilityRole="header">
            {t('profile.passwordTitle')}
          </AppText>
          <TextField
            testID="profile-current-password"
            label={t('profile.currentPassword')}
            password
            value={current}
            onChangeText={(text) => {
              setCurrent(text);
              setCurrentError(null);
            }}
            error={currentError === null ? undefined : t(`profile.${currentError}`)}
          />
          <TextField
            testID="profile-new-password"
            label={t('profile.newPassword')}
            password
            value={next}
            onChangeText={(text) => {
              setNext(text);
              setNextError(null);
            }}
            error={nextError === null ? undefined : t(`profile.${nextError}`)}
            below={<PasswordRules password={next} showErrors={nextError !== null} />}
          />
          {result !== null ? (
            <Notice
              testID="profile-password-result"
              tone={result === 'saved' ? 'info' : 'error'}
              message={t(result === 'saved' ? 'profile.passwordSaved' : 'profile.failed')}
            />
          ) : null}
          <Button
            testID="profile-save-password"
            label={t('profile.savePassword')}
            busy={busy}
            onPress={() => {
              void save();
            }}
          />
        </View>

        <Button
          testID="profile-logout"
          variant="secondary"
          label={t('profile.logout')}
          onPress={() => {
            void signOut().then(() => {
              router.dismissTo('/');
            });
          }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
});
