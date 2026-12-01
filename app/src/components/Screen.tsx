// Root of every screen: background colour, safe areas and the layout direction of the current language.
// Setting `direction` here mirrors every child that uses start/end styles and row layouts (IF-UI-03, NFR-06).
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing } from '@/theme';
import { useTabBarShown } from './TabBar';

interface ScreenProps {
  children: ReactNode;
  /** Scrollable content with keyboard avoidance, for forms. */
  scroll?: boolean;
  /** Safe-area edges to pad. Screens with a navigation header only need the bottom edge. */
  edges?: Edge[];
  contentStyle?: ViewStyle;
  backgroundColor?: string;
  /** A bar drawn by the screen itself above the content, for screens without the navigation header (D-53). */
  header?: ReactNode;
  /**
   * D-134: the mockups' green top (logo or title) with the content on a cream panel with rounded top corners, as on
   * Log in and Create account. Only for scrolling screens.
   */
  hero?: ReactNode;
}

export function Screen({
  children,
  scroll = false,
  edges = ['bottom'],
  contentStyle,
  backgroundColor = colors.background,
  header,
  hero,
}: ScreenProps) {
  const { direction } = useLanguage();
  // D-134: the tab bar already keeps clear of the phone's bottom edge; padding it here too left an empty strip.
  const tabBar = useTabBarShown();
  const safeEdges = tabBar ? edges.filter((edge) => edge !== 'bottom') : edges;

  const content =
    scroll && hero !== undefined ? (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.heroScroll}
          keyboardShouldPersistTaps="handled"
          bounces={false}
        >
          <View style={styles.hero}>{hero}</View>
          <View style={[styles.sheet, contentStyle]}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    ) : scroll ? (
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, contentStyle]}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    ) : (
      <View style={[styles.flex, contentStyle]}>{children}</View>
    );

  return (
    <SafeAreaView
      edges={safeEdges}
      style={[
        styles.flex,
        { backgroundColor: hero !== undefined ? colors.primary : backgroundColor, direction },
      ]}
    >
      <View testID="screen-root" style={[styles.flex, { direction }]}>
        {header}
        {content}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  heroScroll: {
    flexGrow: 1,
  },
  hero: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl + spacing.md,
    gap: spacing.sm,
  },
  sheet: {
    flexGrow: 1,
    marginTop: -spacing.xl,
    backgroundColor: colors.background,
    borderTopStartRadius: radius.xl + 8,
    borderTopEndRadius: radius.xl + 8,
    padding: spacing.xl,
    paddingTop: spacing.xxl,
    gap: spacing.lg,
  },
  scrollContent: {
    flexGrow: 1,
    padding: spacing.xl,
    gap: spacing.lg,
  },
});
