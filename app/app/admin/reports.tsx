// US-49 (FR-TGI-10, D-133): the administrator's bad-bag reports, oldest first: the vendor, the listing, what was wrong,
// the customer's reason and photo (who reported it is not shown). The administrator takes no action, warns the vendor
// (a notification with an optional note) or suspends the vendor (US-08), after confirming.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { decideBadBagReport, getBadBagReports, type BadBagReport, type ModerationAction } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { ListingPhoto } from '@/components/ListingPhoto';
import { ModerationChoices } from '@/components/ModerationChoices';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { useLanguage } from '@/i18n/LanguageProvider';
import { formatDateTime } from '@/listings/formatDateTime';
import { colors, radius, spacing, cardShadow } from '@/theme';

const KIND_KEY = { Spoiled: 'spoiled', 'Not as described': 'notAsDescribed' } as const;

export default function ReportsScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const { token, signOut } = useAuth();
  const [reports, setReports] = useState<BadBagReport[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const show = useCallback(
    (result: Awaited<ReturnType<typeof getBadBagReports>>) => {
      if (result.kind === 'ok') {
        setReports(result.reports);
        setFailed(false);
      } else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
      else setFailed(true);
    },
    [signOut],
  );

  const load = useCallback(async () => {
    if (token !== null) show(await getBadBagReports(token));
  }, [token, show]);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    void getBadBagReports(token).then((result) => {
      if (active) show(result);
    });
    return () => {
      active = false;
    };
  }, [token, show]);

  if (token === null) return <Redirect href="/" />;
  const session = token;

  async function decide(report: BadBagReport, action: ModerationAction, note: string | undefined) {
    setBusy(report.id);
    setMessage(null);
    const result = await decideBadBagReport(session, report.id, action, note);
    setBusy(null);
    if (result.kind === 'ok') {
      setMessage({ tone: 'info', text: t(`moderation.reports.done.${result.value.status}`) });
    } else if (result.kind === 'unauthorized' || result.kind === 'suspended') {
      void signOut();
      return;
    } else {
      setMessage({
        tone: 'error',
        text: t(result.kind === 'notAllowed' ? 'moderation.notAllowed' : 'moderation.failed'),
      });
    }
    await load();
  }

  return (
    <Screen scroll>
      <View testID="admin-reports" style={[styles.content, { direction }]}>
        {message !== null ? (
          <Notice testID="reports-message" tone={message.tone} message={message.text} />
        ) : null}
        {failed ? <Notice tone="error" message={t('moderation.loadFailed')} /> : null}
        {reports === null ? (
          failed ? null : (
            <ActivityIndicator color={colors.primary} />
          )
        ) : reports.length === 0 ? (
          <AppText color="textMuted">{t('moderation.reports.empty')}</AppText>
        ) : (
          reports.map((report) => {
            const name =
              (language === 'ar' ? report.listing.nameAr : report.listing.nameEn) ??
              report.listing.nameEn ??
              report.listing.nameAr ??
              t('quickPost.title');
            const shop = report.vendor.shopName;
            return (
              <View key={report.id} testID={`report-${report.id}`} style={styles.card}>
                <AppText variant="label">{t('moderation.reports.about', { name, shop })}</AppText>
                <AppText variant="label" color="error">
                  {t(`report.kinds.${KIND_KEY[report.kind]}`)}
                </AppText>
                <AppText>{report.reason}</AppText>
                <AppText variant="caption" color="textMuted">
                  {formatDateTime(report.createdAt, language)}
                </AppText>
                {report.hasPhoto ? (
                  <ListingPhoto
                    testID={`report-photo-${report.id}`}
                    token={session}
                    listingId={report.id}
                    source="report"
                    style={styles.photo}
                  />
                ) : null}
                <ModerationChoices<ModerationAction>
                  testID={`report-actions-${report.id}`}
                  busy={busy === report.id}
                  choices={[
                    {
                      key: 'no_action',
                      label: t('moderation.reports.noAction'),
                      confirm: t('moderation.reports.confirmNoAction'),
                      withNote: false,
                    },
                    {
                      key: 'warn',
                      label: t('moderation.reports.warn'),
                      confirm: t('moderation.reports.confirmWarn', { shop }),
                      withNote: true,
                    },
                    {
                      key: 'suspend',
                      label: t('moderation.reports.suspend'),
                      confirm: t('moderation.reports.confirmSuspend', { shop }),
                      withNote: true,
                    },
                  ]}
                  onDecide={(action, note) => {
                    void decide(report, action, note);
                  }}
                />
              </View>
            );
          })
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.md,
  },
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    ...cardShadow,
  },
  photo: {
    width: '100%',
    height: 180,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
});
