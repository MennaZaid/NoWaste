// Root of every screen: background colour, safe areas and the layout direction of the current language.
// Setting `direction` here mirrors every child that uses start/end styles and row layouts (IF-UI-03, NFR-06).
import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import {
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing } from '@/theme';
import { useTabBarShown } from './TabBar';
import { useKeyboardOverlap } from './useKeyboardOverlap';

/** Space kept between the focused field and the top of the keyboard, in points. */
const FIELD_MARGIN = 24;

/**
 * How far to scroll so a field whose bottom is at `fieldBottom` ends `FIELD_MARGIN` above `visibleBottom` (the top of
 * the keyboard); 0 when it is already in sight.
 */
export function scrollToShowField(fieldBottom: number, visibleBottom: number): number {
  return Math.max(0, Math.round(fieldBottom + FIELD_MARGIN - visibleBottom));
}

interface ScreenProps {
  children: ReactNode;
  /**
   * Scrollable content, for forms. While the keyboard is open the screen ends right above it, so nothing is hidden,
   * and the field being typed in is scrolled into sight (Maryam, 2026-12-01).
   */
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

  // Expo draws Android apps edge to edge, so the window does not shrink for the keyboard (KeyboardAvoidingView did
  // nothing there). The part the keyboard covers is measured (D-130) and kept free, on both platforms.
  const area = useRef<ComponentRef<typeof View>>(null);
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const keyboard = useKeyboardOverlap(area);

  useEffect(() => {
    if (keyboard <= 0 || !scroll) return;
    // After the screen has made room, bring the field being typed in above the keyboard.
    const timer = setTimeout(() => {
      const field = TextInput.State.currentlyFocusedInput();
      const box = area.current;
      if (field === null || field === undefined || box === null) return;
      box.measureInWindow((_x, boxY, _w, boxHeight) => {
        field.measureInWindow((_fx, fieldY, _fw, fieldHeight) => {
          const by = scrollToShowField(fieldY + fieldHeight, boxY + boxHeight - keyboard);
          if (by > 0) scroller.current?.scrollTo({ y: offset.current + by, animated: true });
        });
      });
    }, 80);
    return () => {
      clearTimeout(timer);
    };
  }, [keyboard, scroll]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  };

  const content =
    scroll && hero !== undefined ? (
      <View ref={area} testID="screen-keyboard-area" style={[styles.flex, { paddingBottom: keyboard }]}>
        <ScrollView
          ref={scroller}
          style={styles.flex}
          contentContainerStyle={styles.heroScroll}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
        >
          <View style={styles.hero}>{hero}</View>
          <View style={[styles.sheet, contentStyle]}>{children}</View>
        </ScrollView>
      </View>
    ) : scroll ? (
      <View ref={area} testID="screen-keyboard-area" style={[styles.flex, { paddingBottom: keyboard }]}>
        <ScrollView
          ref={scroller}
          style={styles.flex}
          contentContainerStyle={[styles.scrollContent, contentStyle]}
          keyboardShouldPersistTaps="handled"
          onScroll={onScroll}
          scrollEventThrottle={32}
        >
          {children}
        </ScrollView>
      </View>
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
