// US-09: English / العربية switch (FR-ACC-09, IF-UI-02). Shown on the Welcome screen and in every screen header.
// Each language name is written in its own language, so it can be found whatever language is active.
// Decision D-38: the switch itself is not mirrored. It always reads "E | ع" from left to right, so the two options do
// not swap places when the language changes and the user can tap the same spot to switch back.
// D-134: the mockups' orange pill: the chosen language sits in a white circle. Screen readers still hear the full
// names ("English", "العربية").
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Language } from '@nowaste/shared';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, fonts, radius } from '@/theme';
import { AppText } from './AppText';

interface LanguageSwitchProps {
  /** Kept for the callers; the pill looks the same on cream and on green. */
  tone?: 'light' | 'onDark';
  compact?: boolean;
}

// The Arabic letter is drawn much larger than a Latin capital at the same font size, so the E gets a bigger size
// (`scale`) to look the same size as the ع (Maryam, 2026-12-01).
const OPTIONS: readonly { value: Language; short: string; scale: number }[] = [
  { value: 'en', short: 'E', scale: 1.3 },
  { value: 'ar', short: 'ع', scale: 1 },
];

export function LanguageSwitch({ compact = false }: LanguageSwitchProps) {
  const { t } = useTranslation();
  const { language, setLanguage } = useLanguage();
  const size = compact ? 34 : 40;

  return (
    <View
      testID="language-switch"
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language.groupLabel')}
      style={[styles.pill, { padding: compact ? 3 : 4 }]}
    >
      {OPTIONS.map((option) => {
        const selected = option.value === language;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={t(`language.${option.value}`)}
            accessibilityHint={t('language.optionHint')}
            accessibilityState={{ selected }}
            hitSlop={6}
            onPress={() => {
              if (!selected) void setLanguage(option.value);
            }}
            style={[styles.option, { width: size, height: size }, selected && styles.selected]}
          >
            <AppText
              center
              color={selected ? 'cta' : 'onCta'}
              style={[
                styles.letter,
                {
                  fontSize: Math.round((compact ? 16 : 18) * option.scale),
                  lineHeight: Math.round((compact ? 16 : 18) * option.scale * 1.35),
                },
              ]}
            >
              {option.short}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // D-38: never mirrored.
  pill: {
    direction: 'ltr',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.cta,
  },
  option: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selected: {
    backgroundColor: colors.surface,
  },
  letter: {
    fontFamily: fonts.display[700],
  },
});
