// Primary, secondary and text-link buttons with clear pressed, disabled and busy states (NFR-07a).
// D-134: the mockups' look: a rounded orange pill for the main action, a white pill with a green outline for the
// others, the label in the rounded display font.
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { AppText } from './AppText';
import { colors, fontFor, minTouchSize, radius, spacing, type ColorName } from '@/theme';

type Variant = 'primary' | 'secondary' | 'link';

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  /** Shown instead of the label while busy, for example "Creating your account…". */
  busyLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  testID?: string;
}

const textColor: Record<Variant, ColorName> = {
  primary: 'onCta',
  secondary: 'primary',
  link: 'primary',
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  busyLabel,
  busy = false,
  disabled = false,
  accessibilityHint,
  testID,
}: ButtonProps) {
  const { language } = useLanguage();
  const inactive = disabled || busy;
  const shownLabel = busy && busyLabel !== undefined ? busyLabel : label;
  // D-96: a disabled button (not a busy one) is grey, so it clearly cannot be pressed.
  const greyed = disabled && !busy;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={shownLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy }}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && variant === 'primary' && styles.primaryPressed,
        pressed && variant !== 'primary' && styles.lightPressed,
        busy && styles.inactive,
        greyed && styles.disabled,
      ]}
    >
      <View style={styles.content}>
        {busy ? <ActivityIndicator color={colors[textColor[variant]]} /> : null}
        <AppText
          variant="label"
          color={greyed ? 'textMuted' : textColor[variant]}
          center
          style={[
            variant === 'link'
              ? styles.linkText
              : { fontFamily: fontFor('display', 700, language), fontSize: 17 },
          ]}
        >
          {shownLabel}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: minTouchSize + 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primary: {
    backgroundColor: colors.cta,
  },
  primaryPressed: {
    backgroundColor: colors.ctaPressed,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primary,
  },
  link: {
    minHeight: minTouchSize,
    paddingHorizontal: spacing.sm,
    backgroundColor: 'transparent',
  },
  lightPressed: {
    backgroundColor: colors.accent,
  },
  inactive: {
    opacity: 0.6,
  },
  disabled: {
    backgroundColor: colors.disabled,
    borderColor: colors.disabled,
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    // A long label wraps inside the pill instead of being cut off.
    maxWidth: '100%',
  },
  linkText: {
    textDecorationLine: 'underline',
  },
});
