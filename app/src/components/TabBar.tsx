// D-134 (Maryam, 2026-12-01): the bottom tab bar of the mockups, one set per role group. It only moves between the
// screens that already exist; nothing about what a screen does changes.
//   Customer: Explore (the map) · Orders (my reservations) · Assistant · Profile
//   Vendor:   Home · Listings · Orders · Shop (the shop's menu: branches, hours, ratings, impact, account)
//   Partner:  Home · Impact · Profile
//   Admin:    Review (applications) · Ramadan · Impact · Manage (accounts, reports, flags, account)
// It is hidden before login, while an application waits or is refused, and on the forms that take the whole screen
// (registration, new listing, card payment, Zakat).
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { SessionUser } from '@/api/client';
import { roleGroupOf, useAuth, useOptionalAuth, type RoleGroup } from '@/auth/AuthProvider';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, spacing } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { ProfileMenuSheet } from './ProfileMenu';

interface Tab {
  key: string;
  icon: IconName;
  href: Href;
  /** The paths (beginnings) that belong to this tab. */
  owns: readonly string[];
}

const TABS: Record<RoleGroup, readonly Tab[]> = {
  consumer: [
    { key: 'explore', icon: 'map', href: '/home', owns: ['/home', '/offers'] },
    {
      key: 'orders',
      icon: 'bag',
      href: '/reservations?scope=active' as Href,
      owns: ['/reservations', '/zakat'],
    },
    { key: 'assistant', icon: 'chat', href: '/assistant', owns: ['/assistant'] },
    { key: 'profile', icon: 'user', href: '/profile', owns: ['/profile', '/impact', '/notifications'] },
  ],
  vendor: [
    { key: 'home', icon: 'home', href: '/home', owns: ['/home', '/notifications'] },
    { key: 'listings', icon: 'list', href: '/listings', owns: ['/listings'] },
    // D-135: the mockup's Orders tab (before Shop, which owns the other /vendor pages).
    { key: 'orders', icon: 'receipt', href: '/vendor/orders' as Href, owns: ['/vendor/orders'] },
    { key: 'shop', icon: 'store', href: '/profile', owns: ['/profile', '/vendor', '/impact'] },
  ],
  partner: [
    { key: 'home', icon: 'home', href: '/home', owns: ['/home', '/partner', '/notifications'] },
    { key: 'impact', icon: 'barChart', href: '/impact', owns: ['/impact'] },
    { key: 'profile', icon: 'user', href: '/profile', owns: ['/profile'] },
  ],
  admin: [
    { key: 'review', icon: 'clipboard', href: '/home', owns: ['/home', '/notifications'] },
    { key: 'ramadan', icon: 'moon', href: '/admin/ramadan', owns: ['/admin/ramadan'] },
    { key: 'impact', icon: 'barChart', href: '/impact', owns: ['/impact'] },
    {
      key: 'manage',
      icon: 'settings',
      href: '/profile',
      owns: ['/profile', '/admin/accounts', '/admin/reports', '/admin/flags'],
    },
  ],
};

/** The screens that take the whole screen: no tab bar there. */
const FULL_SCREEN = [
  '/register',
  '/signup',
  '/registered',
  '/applied',
  '/login',
  '/listings/new',
  '/listings/quick',
  '/pay',
  '/zakat/new',
];

/** Whether the tab bar is drawn for this account on this path (also used by Screen, D-134). */
export function tabBarShown(user: SessionUser | null, path: string): boolean {
  if (
    user === null ||
    path === '/' ||
    FULL_SCREEN.some((start) => path === start || path.startsWith(`${start}/`))
  ) {
    return false;
  }
  const group = roleGroupOf(user.role);
  // An application that waits or was refused, or a suspended account, has only its home screen.
  return !((group === 'vendor' || group === 'partner') && user.status !== 'Approved');
}

/** True while the tab bar is on screen; screens then leave the bottom safe area to it (no double gap). */
export function useTabBarShown(): boolean {
  const auth = useOptionalAuth();
  const path = usePathname();
  return tabBarShown(auth?.user ?? null, path);
}

function owns(tab: Tab, path: string): boolean {
  return tab.owns.some((start) => path === start || path.startsWith(`${start}/`));
}

export function TabBar() {
  const { t } = useTranslation();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { direction } = useLanguage();
  const { user } = useAuth();
  // D-94: the customer's Profile tab opens the profile menu (Active, Past, Zakat, Impact, Edit profile).
  const [menuOpen, setMenuOpen] = useState(false);

  if (!tabBarShown(user, path) || user === null) return null;
  const group = roleGroupOf(user.role);
  const tabs = TABS[group];
  // The admin's applications page (/admin/<id>) belongs to Review.
  const active = tabs.find((tab) => owns(tab, path))?.key ?? (path.startsWith('/admin/') ? 'review' : null);

  return (
    <>
      <View
        testID="tab-bar"
        accessibilityRole="tablist"
        style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm), direction }]}
      >
        {tabs.map((tab) => {
          const selected = tab.key === active;
          const opensMenu = group === 'consumer' && tab.key === 'profile';
          return (
            <Pressable
              key={tab.key}
              testID={`tab-${tab.key}`}
              accessibilityRole="tab"
              accessibilityLabel={opensMenu ? t('profile.menu') : t(`tabs.${tab.key}`)}
              accessibilityState={{ selected }}
              onPress={() => {
                if (opensMenu) setMenuOpen(true);
                else if (!selected || path !== tab.href) router.navigate(tab.href);
              }}
              style={styles.tab}
            >
              <Icon name={tab.icon} size={24} color={selected ? 'primary' : 'textMuted'} />
              <AppText
                variant={selected ? 'label' : 'caption'}
                center
                color={selected ? 'primary' : 'textMuted'}
                style={styles.label}
              >
                {t(`tabs.${tab.key}`)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <ProfileMenuSheet
        open={menuOpen}
        onClose={() => {
          setMenuOpen(false);
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    gap: 2,
  },
  label: {
    fontSize: 13,
    lineHeight: 18,
  },
});
