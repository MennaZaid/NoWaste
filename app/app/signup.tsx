// Sign up as (D-135, the mockups' second screen; the role selection of D-30 moved here from Welcome): the user
// says who they are (Customer, Vendor, Partner or Administrator), then Continue opens the matching Register form.
// Partners choose Charity, Composting or Other on the Register screen. Administrators only log in: their accounts
// are created by the team (SRS 2.7), so choosing Administrator shows that note and Log in instead of Continue.
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BrandMark } from '@/components/BrandMark';
import { Button } from '@/components/Button';
import { ROLE_ICONS } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { OptionList } from '@/components/OptionList';
import { Screen } from '@/components/Screen';
import { spacing } from '@/theme';

const SIGN_UP_AS = ['consumer', 'vendor', 'partner', 'admin'] as const;
type SignUpAs = (typeof SIGN_UP_AS)[number];

export default function SignUpAsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [role, setRole] = useState<SignUpAs | null>(null);

  return (
    <Screen scroll edges={['bottom']} hero={<BrandMark />}>
      <View style={styles.texts}>
        <AppText variant="title" center accessibilityRole="header">
          {t('signUp.title')}
        </AppText>
        <AppText color="textMuted" center>
          {t('signUp.subtitle')}
        </AppText>
      </View>

      <OptionList<SignUpAs>
        testID="welcome-roles"
        label={t('welcome.roleLabel')}
        options={SIGN_UP_AS.map((value) => ({
          value,
          label: t(`welcome.roles.${value}`),
          description: t(`welcome.roles.${value}Description`),
          icon: ROLE_ICONS[value],
        }))}
        selected={role === null ? [] : [role]}
        onToggle={(next) => {
          setRole(next);
        }}
      />

      {role === 'admin' ? (
        <View style={styles.actions}>
          <Notice tone="info" message={t('welcome.adminNote')} />
          <Button
            testID="welcome-login"
            label={t('welcome.login')}
            accessibilityHint={t('welcome.loginHint')}
            onPress={() => {
              router.push('/login');
            }}
          />
        </View>
      ) : (
        <Button
          testID="welcome-register"
          label={t('signUp.continue')}
          accessibilityHint={t('welcome.registerHint')}
          disabled={role === null}
          onPress={() => {
            if (role !== null) router.push({ pathname: '/register', params: { role } });
          }}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  texts: {
    gap: spacing.xs,
  },
  actions: {
    gap: spacing.md,
  },
});
