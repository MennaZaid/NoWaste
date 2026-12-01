// The customer's profile icon in the home header (D-94, asked for by Maryam on 2026-11-14): a person drawn with plain
// views (no icon font, like Log out, D-52) in a button of the same size. It opens a small menu with Active
// reservations, Past reservations (FR-RES-08) and Edit profile (FR-ACC-06, D-95). Screen readers read "Profile menu".
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, minTouchSize, radius, spacing, cardShadow } from '@/theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

type Item = { key: 'active' | 'past' | 'zakat' | 'impact' | 'edit'; icon: IconName; go: () => void };

/**
 * D-94 menu, also opened by the customer's Profile tab (D-134): Active reservations, Past reservations, Zakat
 * receipts, Impact and Edit profile, shown as the mockups' bottom sheet with icon rows.
 */
export function ProfileMenuSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { direction } = useLanguage();
  const insets = useSafeAreaInsets();

  const choose = (go: () => void) => () => {
    onClose();
    go();
  };
  const items: Item[] = [
    // The list route is app/reservations/index.tsx; written as a URL so it does not depend on the generated route
    // types (app/.expo/types, made by expo start and not in git).
    { key: 'active', icon: 'bag', go: () => router.push('/reservations?scope=active' as Href) },
    { key: 'past', icon: 'clock', go: () => router.push('/reservations?scope=past' as Href) },
    // US-43 (FR-TGI-06): the consumer's Zakat receipts.
    { key: 'zakat', icon: 'gift', go: () => router.push('/zakat' as Href) },
    // US-44 (FR-TGI-07): the impact numbers.
    { key: 'impact', icon: 'barChart', go: () => router.push('/impact' as Href) },
    { key: 'edit', icon: 'user', go: () => router.push('/profile') },
  ];

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        testID="profile-menu-close"
        accessibilityRole="button"
        accessibilityLabel={t('profile.close')}
        style={styles.backdrop}
        onPress={onClose}
      />
      <View
        testID="profile-menu"
        style={[styles.menu, { direction, paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
        accessibilityRole="menu"
      >
        <View style={styles.handle} />
        {items.map((item) => (
          <Pressable
            key={item.key}
            testID={`profile-menu-${item.key}`}
            accessibilityRole="menuitem"
            onPress={choose(item.go)}
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}
          >
            <View style={styles.tile}>
              <Icon name={item.icon} size={20} color="cta" />
            </View>
            <AppText variant="label" style={styles.itemText}>
              {t(`profile.${item.key}`)}
            </AppText>
            <Icon name="chevron" size={18} color="textMuted" />
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

export function ProfileMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Pressable
        testID="header-profile"
        accessibilityRole="button"
        accessibilityLabel={t('profile.menu')}
        hitSlop={4}
        onPress={() => {
          setOpen(true);
        }}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <View style={styles.icon} importantForAccessibility="no-hide-descendants">
          <View style={styles.head} />
          <View style={styles.body} />
        </View>
      </Pressable>
      <ProfileMenuSheet
        open={open}
        onClose={() => {
          setOpen(false);
        }}
      />
    </>
  );
}

const ICON = 24;
const LINE = 2;

const styles = StyleSheet.create({
  button: {
    width: minTouchSize,
    height: minTouchSize,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  pressed: {
    backgroundColor: colors.accent,
  },
  icon: {
    width: ICON,
    height: ICON,
    alignItems: 'center',
  },
  head: {
    width: 10,
    height: 10,
    marginTop: 1,
    borderRadius: 5,
    borderWidth: LINE,
    borderColor: colors.primary,
  },
  body: {
    width: 18,
    height: 9,
    marginTop: 2,
    borderTopStartRadius: 9,
    borderTopEndRadius: 9,
    borderWidth: LINE,
    borderBottomWidth: 0,
    borderColor: colors.primary,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  menu: {
    position: 'absolute',
    bottom: 0,
    start: 0,
    end: 0,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
    borderTopStartRadius: radius.xl,
    borderTopEndRadius: radius.xl,
    backgroundColor: colors.background,
    ...cardShadow,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: spacing.sm,
    backgroundColor: colors.border,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: minTouchSize + 8,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  tile: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.ctaSoft,
  },
  itemText: {
    flex: 1,
  },
});
