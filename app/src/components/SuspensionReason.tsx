// E-ACC-06 (Maryam, 2026-12-01): on the home screen of a suspended account, why it was suspended: the missed pickups
// of a no-show flag (FR-TGI-04), a bad-bag report (FR-TGI-10) or another decision of the NoWaste team, with the team's
// note and the date. Read from GET /auth/suspension; while it loads or if it cannot be read, only the general message
// above it is shown.
import { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { getMySuspension, type Suspension } from '@/api/client';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { formatDateTime } from '@/listings/formatDateTime';
import { spacing } from '@/theme';
import { AppText } from './AppText';
import { Notice } from './Notice';

export function SuspensionReason({ token }: { token: string }) {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const [suspension, setSuspension] = useState<Suspension | null>(null);

  useEffect(() => {
    let active = true;
    void getMySuspension(token)
      .then((result) => {
        if (active && result.kind === 'ok') setSuspension(result.suspension);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);

  if (suspension === null) return null;
  const reason =
    suspension.cause === 'no_shows' && suspension.noShows !== null && suspension.withinDays !== null
      ? t('home.suspendedWhy.no_shows', {
          shown: localDigits(suspension.noShows, language),
          days: localDigits(suspension.withinDays, language),
        })
      : t(`home.suspendedWhy.${suspension.cause === 'no_shows' ? 'other' : suspension.cause}`);

  return (
    <View testID="home-suspension-reason" style={styles.box}>
      <Notice tone="error" message={reason} />
      {suspension.note !== null ? (
        <AppText testID="home-suspension-note">{t('home.suspendedNote', { note: suspension.note })}</AppText>
      ) : null}
      <AppText variant="caption" color="textMuted">
        {t('home.suspendedSince', { date: formatDateTime(suspension.since, language) })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
  },
});
