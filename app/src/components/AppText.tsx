// All text in the app goes through AppText, so it follows the reading direction of the current language (NFR-06).
// D-134: titles and headings use the rounded display font of the mockups; body text uses Figtree in English and the
// display font's regular weights in Arabic (Figtree has no Arabic letters).
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, fontFor, typography, type ColorName, type TextVariant } from '@/theme';

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: ColorName;
  center?: boolean;
}

export function AppText({ variant = 'body', color = 'text', center = false, style, ...rest }: AppTextProps) {
  const { direction, language } = useLanguage();
  const base = typography[variant];
  const alignment: TextStyle = {
    writingDirection: direction,
    // The only place where a side is chosen: it is computed from the language, so text always starts on the
    // reading side (right in Arabic, left in English). Layout spacing elsewhere uses start/end.
    textAlign: center ? 'center' : direction === 'rtl' ? 'right' : 'left',
  };
  // A custom font file already has its weight, so the weight style is left out (Android would fake a bold).
  const font: TextStyle = {
    fontSize: base.fontSize,
    fontFamily: fontFor(base.family, base.weight, language),
  };
  const lineHeight = Math.round(base.fontSize * (base.family === 'display' || language === 'ar' ? 1.5 : 1.4));
  return (
    <Text style={[font, { color: colors[color], lineHeight }, alignment, styles.text, style]} {...rest} />
  );
}

const styles = StyleSheet.create({
  text: {
    flexShrink: 1,
  },
});
