// Welcome screen (US-09, US-04): the logo and name on green, then a cream card with the welcome message and two
// buttons, Log in and Sign up (D-135, the mockups' order; replaces the role list of D-30, which moved to Sign up as,
// app/signup.tsx). With a saved session it opens the home screen instead.
// The language can be switched here before registration or login (FR-ACC-09, IF-UI-02).
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Redirect, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AppText } from '@/components/AppText';
import { BrandMark } from '@/components/BrandMark';
import { Button } from '@/components/Button';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { Screen } from '@/components/Screen';
import { ServerStatus } from '@/components/ServerStatus';
import { useAuth } from '@/auth/AuthProvider';
import { colors, radius, spacing } from '@/theme';

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { phase, token } = useAuth();

  // US-04: with a saved session the app opens on the home screen of the user's role.
  if (phase === 'restoring') {
    return (
      <Screen contentStyle={styles.loading}>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }
  if (token !== null) return <Redirect href="/home" />;

  return (
    <Screen edges={['top', 'bottom']} backgroundColor={colors.primary}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
        <View style={styles.topBar}>
          <LanguageSwitch tone="onDark" compact />
        </View>
        <View style={styles.hero}>
          <BrandMark layout="stacked" />
        </View>

        <View style={styles.card}>
          <View style={styles.texts}>
            <AppText variant="heading" center accessibilityRole="header">
              {t('welcome.tagline')}
            </AppText>
            <AppText color="textMuted" center>
              {t('welcome.message')}
            </AppText>
          </View>
          <View style={styles.actions}>
            {/* US-04: one Log in screen for every role; the server says which role the account has. */}
            <Button
              testID="welcome-login"
              variant="secondary"
              label={t('welcome.login')}
              accessibilityHint={t('welcome.loginHint')}
              onPress={() => {
                router.push('/login');
              }}
            />
            <Button
              testID="welcome-signup"
              label={t('welcome.signUp')}
              accessibilityHint={t('welcome.signUpHint')}
              onPress={() => {
                router.push('/signup' as never);
              }}
            />
          </View>
          <ServerStatus />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  scroll: {
    flexGrow: 1,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  // D-38: the language switch stays in the top corner on the same side in both languages (not mirrored).
  topBar: {
    direction: 'ltr',
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  hero: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.xl + 12,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
    gap: spacing.xl,
  },
  texts: {
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.md,
  },
});
