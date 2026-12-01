// D-135 (Maryam, 2026-12-01): the mockups' logo with the app name in big white letters, on the green top of
// Welcome (stacked: logo above the name) and of Sign up as and Log in (side by side). The name is the same text
// in both languages, so the mark is never mirrored.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { fonts, spacing } from '@/theme';
import { AppText } from './AppText';
import { Logo } from './Logo';

export function BrandMark({ layout = 'row' }: { layout?: 'stacked' | 'row' }) {
  const { t } = useTranslation();
  const stacked = layout === 'stacked';
  return (
    <View style={[styles.mark, stacked ? styles.stacked : styles.row]}>
      <Logo width={stacked ? 190 : 110} />
      <AppText
        color="onPrimary"
        center={stacked}
        importantForAccessibility="no"
        style={[styles.name, { fontSize: stacked ? 52 : 40, lineHeight: stacked ? 62 : 46 }]}
      >
        {stacked ? t('app.name') : t('app.name').replace(/^No/, 'No\n')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    // The logo and the name keep their places in Arabic too.
    direction: 'ltr',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stacked: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  name: {
    fontFamily: fonts.display[800],
  },
});
