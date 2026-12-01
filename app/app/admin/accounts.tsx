// US-08 (FR-ACC-08, E-ACC-06, D-133): the administrator's accounts: approved and suspended vendors and partners, and
// suspended customers, suspended first. An active vendor or partner can be suspended (they lose access, their offers
// are hidden, open reservations are cancelled and refunded) or removed for good; a suspended account can be
// reinstated (its hidden offers stay hidden) or, for a vendor or partner, removed. Each step is confirmed first.
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { getModeratedAccounts, moderateAccount, type ModeratedAccount } from '@/api/client';
import { useAuth } from '@/auth/AuthProvider';
import { AppText } from '@/components/AppText';
import { ModerationChoices, type ModerationChoice } from '@/components/ModerationChoices';
import { Notice } from '@/components/Notice';
import { Screen } from '@/components/Screen';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, radius, spacing, cardShadow } from '@/theme';

type AccountAction = 'suspend' | 'remove' | 'reinstate';

export default function AccountsScreen() {
  const { t } = useTranslation();
  const { direction } = useLanguage();
  const { token, signOut } = useAuth();
  const [accounts, setAccounts] = useState<ModeratedAccount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const show = useCallback(
    (result: Awaited<ReturnType<typeof getModeratedAccounts>>) => {
      if (result.kind === 'ok') {
        setAccounts(result.accounts);
        setFailed(false);
      } else if (result.kind === 'unauthorized' || result.kind === 'suspended') void signOut();
      else setFailed(true);
    },
    [signOut],
  );

  const load = useCallback(async () => {
    if (token !== null) show(await getModeratedAccounts(token));
  }, [token, show]);

  useEffect(() => {
    if (token === null) return;
    let active = true;
    void getModeratedAccounts(token).then((result) => {
      if (active) show(result);
    });
    return () => {
      active = false;
    };
  }, [token, show]);

  if (token === null) return <Redirect href="/" />;
  const session = token;

  const nameOf = (account: ModeratedAccount) => account.name ?? account.contact;

  function choicesFor(account: ModeratedAccount): ModerationChoice<AccountAction>[] {
    const name = nameOf(account);
    const business = account.role !== 'consumer';
    const remove: ModerationChoice<AccountAction> = {
      key: 'remove',
      label: t('moderation.accounts.remove'),
      confirm: t('moderation.accounts.confirmRemove', { name }),
      withNote: true,
    };
    if (account.status === 'Suspended') {
      const reinstate: ModerationChoice<AccountAction> = {
        key: 'reinstate',
        label: t('moderation.accounts.reinstate'),
        confirm: t('moderation.accounts.confirmReinstate', { name }),
        withNote: false,
        primary: true,
      };
      return business ? [reinstate, remove] : [reinstate];
    }
    return [
      {
        key: 'suspend',
        label: t('moderation.accounts.suspend'),
        confirm: t('moderation.accounts.confirmSuspend', { name }),
        withNote: true,
      },
      remove,
    ];
  }

  async function decide(account: ModeratedAccount, action: AccountAction, note: string | undefined) {
    setBusy(account.id);
    setMessage(null);
    const result = await moderateAccount(session, account.id, action, note);
    setBusy(null);
    if (result.kind === 'ok') {
      setMessage({
        tone: 'info',
        text: t(`moderation.accounts.done.${result.value.status}`, { name: nameOf(account) }),
      });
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
      <View testID="admin-accounts" style={[styles.content, { direction }]}>
        {message !== null ? (
          <Notice testID="accounts-message" tone={message.tone} message={message.text} />
        ) : null}
        {failed ? <Notice tone="error" message={t('moderation.loadFailed')} /> : null}
        {accounts === null ? (
          failed ? null : (
            <ActivityIndicator color={colors.primary} />
          )
        ) : accounts.length === 0 ? (
          <AppText color="textMuted">{t('moderation.accounts.empty')}</AppText>
        ) : (
          accounts.map((account) => (
            <View key={account.id} testID={`account-${account.id}`} style={styles.card}>
              <AppText variant="label">{nameOf(account)}</AppText>
              <AppText color="textMuted">
                {`${t(`moderation.roles.${account.role}`)} · ${account.contact}`}
              </AppText>
              <AppText
                testID={`account-status-${account.id}`}
                variant="label"
                color={account.status === 'Suspended' ? 'error' : 'primary'}
              >
                {t(`moderation.statuses.${account.status}`)}
              </AppText>
              <ModerationChoices<AccountAction>
                testID={`account-actions-${account.id}`}
                choices={choicesFor(account)}
                busy={busy === account.id}
                onDecide={(action, note) => {
                  void decide(account, action, note);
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
