// US-42 (FR-TGI-04, BR-08, D-133): customers flagged for missed pickups, oldest first ("3 missed pickups in 30 days",
// the numbers from the settings row BR-08). The administrator takes no action, warns the customer (a notification
// with an optional note) or suspends the customer (they lose access; their open reservations are cancelled and
// refunded), after confirming. A suspended customer can be reinstated from Accounts.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { decideAccountFlag, getAccountFlags, type AccountFlag, type ModerationAction } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { ModerationChoices } from '@/components/ModerationChoices';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { localDigits } from '@/i18n/digits';
import { useLanguage } from '@/i18n/LanguageProvider';
import { formatDateTime } from '@/listings/formatDateTime';
import { colors, radius, spacing, cardShadow } from '@/theme';

export default function FlagsScreen() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const { token, signOut } = useAuth();
  const [flags, setFlags] = useState<AccountFlag[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const show = useCallback(
    (result: Awaited<ReturnType<typeof getAccountFlags>>) => {
      if (result.kind === 'ok') {
        setFlags(result.flags);
        setFailed(false);
      } else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
      else setFailed(true);
    },
    [signOut],
  );

  const load = useCallback(async () => {
    if (token !== null) show(await getAccountFlags(token));
  }, [token, show]);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    void getAccountFlags(token).then((result) => {
      if (active) show(result);
    });
    return () => {
      active = false;
    };
  }, [token, show]);

  if (token === null) return <Redirect href="/" />;
  const session = token;

  async function decide(flag: AccountFlag, action: ModerationAction, note: string | undefined) {
    setBusy(flag.id);
    setMessage(null);
    const result = await decideAccountFlag(session, flag.id, action, note);
    setBusy(null);
    if (result.kind === 'ok') {
      setMessage({ tone: 'info', text: t(`moderation.flags.done.${result.value.status}`) });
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
      <View testID="admin-flags" style={[styles.content, { direction }]}>
        {message !== null ? (
          <Notice testID="flags-message" tone={message.tone} message={message.text} />
        ) : null}
        {failed ? <Notice tone="error" message={t('moderation.loadFailed')} /> : null}
        {flags === null ? (
          failed ? null : (
            <ActivityIndicator color={colors.primary} />
          )
        ) : flags.length === 0 ? (
          <AppText color="textMuted">{t('moderation.flags.empty')}</AppText>
        ) : (
          flags.map((flag) => (
            <View key={flag.id} testID={`flag-${flag.id}`} style={styles.card}>
              <AppText variant="label">{flag.contact}</AppText>
              <AppText color="error">
                {t('moderation.flags.summary', {
                  count: localDigits(flag.noShows, language),
                  days: localDigits(flag.withinDays, language),
                })}
              </AppText>
              <AppText variant="caption" color="textMuted">
                {formatDateTime(flag.createdAt, language)}
              </AppText>
              <ModerationChoices<ModerationAction>
                testID={`flag-actions-${flag.id}`}
                busy={busy === flag.id}
                choices={[
                  {
                    key: 'no_action',
                    label: t('moderation.flags.noAction'),
                    confirm: t('moderation.flags.confirmNoAction'),
                    withNote: false,
                  },
                  {
                    key: 'warn',
                    label: t('moderation.flags.warn'),
                    confirm: t('moderation.flags.confirmWarn', { contact: flag.contact }),
                    withNote: true,
                  },
                  {
                    key: 'suspend',
                    label: t('moderation.flags.suspend'),
                    confirm: t('moderation.flags.confirmSuspend', { contact: flag.contact }),
                    withNote: true,
                  },
                ]}
                onDecide={(action, note) => {
                  void decide(flag, action, note);
                }}
              />
            </View>
          ))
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
});
