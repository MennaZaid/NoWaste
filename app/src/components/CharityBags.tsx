// D-126 (option A): on the vendor's offer page, "Where the bags went": the bags that went to charities (automatically,
// D-112, or as Zakat, D-113), each saying how it ended (✓ collected, ⏳ still to come, ✗ not collected, with the
// customer's refund for Zakat), the same lines as on My listings. The charity's code is typed in the code box below.
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Listing } from '@/api/client';
import { useLanguage } from '@/i18n/LanguageProvider';
import { MARK, charityLines } from '@/listings/bagCounts';
import { spacing } from '@/theme';
import { AppText } from './AppText';

export function CharityBags({ listing, now }: { listing: Listing; now: number }) {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const lines = charityLines(t, listing, language, now);
  if (lines.length === 0) return null;

  return (
    <View testID="charity-bags" style={[styles.box, { direction }]}>
      <AppText variant="label">{t('handover.title')}</AppText>
      {lines.map((line, index) => (
        <AppText
          key={line.text}
          testID={`charity-bags-${String(index)}`}
          color={line.mark === 'failed' ? 'error' : 'text'}
        >
          {`${MARK[line.mark]} ${line.text}`}
        </AppText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.xs,
  },
});
