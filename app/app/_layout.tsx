// Root layout (expo-router). Loads the saved language before any screen renders (US-09), passes the layout
// direction to expo-router's LocaleProvider (headers, back arrows, swipe gestures) and puts the language switch
// in the header of every screen (FR-ACC-09, IF-UI-02, IF-UI-03). When logged in, the header also has Log out (US-04).
import { LocaleProvider, Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import {
  BalooBhaijaan2_400Regular,
  BalooBhaijaan2_500Medium,
  BalooBhaijaan2_600SemiBold,
  BalooBhaijaan2_700Bold,
  BalooBhaijaan2_800ExtraBold,
} from '@expo-google-fonts/baloo-bhaijaan-2';
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
} from '@expo-google-fonts/figtree';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { LanguageProvider, useLanguage } from '@/i18n/LanguageProvider';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { LogoutButton } from '@/components/LogoutButton';
import { AuthProvider } from '@/auth/AuthProvider';
import { TabBar } from '@/components/TabBar';
import { colors, fontFor, spacing } from '@/theme';

function Navigator() {
  const { t } = useTranslation();
  const { direction, language } = useLanguage();
  const greenTop = {
    headerStyle: { backgroundColor: colors.primary },
    headerTintColor: colors.onPrimary,
    headerTitle: () => null,
    headerRight: () => (
      <View style={styles.headerActions}>
        <LanguageSwitch tone="onDark" compact />
      </View>
    ),
  };

  return (
    <LocaleProvider direction={direction}>
      <View style={[styles.root, { direction }]}>
        <Stack
          screenOptions={{
            // D-134: the mockups' header: cream, a green back arrow and a big green title in the display font.
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.primary,
            headerTitleStyle: {
              color: colors.primary,
              fontFamily: fontFor('display', 800, language),
              fontSize: 24,
            },
            headerShadowVisible: false,
            headerBackButtonDisplayMode: 'minimal',
            contentStyle: { backgroundColor: colors.background },
            // D-42: the language switch is the last item, so it sits at the outer edge of the header (on the right
            // in English); Log out, when logged in, comes just before it.
            headerRight: () => (
              <View style={styles.headerActions}>
                <LogoutButton />
                <LanguageSwitch compact />
              </View>
            ),
          }}
        >
          {/* The Welcome screen has no header; its language switch is in the screen itself. */}
          <Stack.Screen
            name="index"
            options={{ headerShown: false, headerRight: () => null, title: t('welcome.title') }}
          />
          {/* D-134: Create account and Log in have the mockups' green top; the title is drawn on the screen. */}
          <Stack.Screen name="register" options={{ title: t('register.title'), ...greenTop }} />
          <Stack.Screen
            name="registered"
            options={{ title: t('registered.title'), headerBackVisible: false, gestureEnabled: false }}
          />
          <Stack.Screen
            name="applied"
            options={{ title: t('applied.title'), headerBackVisible: false, gestureEnabled: false }}
          />
          <Stack.Screen name="login" options={{ title: t('login.title'), ...greenTop }} />
          <Stack.Screen name="signup" options={{ title: t('signUp.title'), ...greenTop }} />
          <Stack.Screen
            name="home"
            // D-53: the home screen of every role draws its own header (HomeHeader: logo and Log out at the start,
            // the language switch at the end, D-42), because the native header lost its start side in Arabic on
            // Android. The title is kept for screen readers and the app switcher.
            options={{
              title: t('home.title'),
              headerShown: false,
              headerRight: () => null,
              gestureEnabled: false,
            }}
          />
          <Stack.Screen name="admin/[userId]" options={{ title: t('admin.detailsTitle') }} />
          <Stack.Screen name="admin/ramadan" options={{ title: t('ramadan.adminTitle') }} />
          <Stack.Screen name="admin/accounts" options={{ title: t('moderation.accounts.title') }} />
          <Stack.Screen name="admin/reports" options={{ title: t('moderation.reports.title') }} />
          <Stack.Screen name="admin/flags" options={{ title: t('moderation.flags.title') }} />
          <Stack.Screen name="listings/new" options={{ title: t('listing.title') }} />
          <Stack.Screen name="listings/quick" options={{ title: t('quickPost.title') }} />
          <Stack.Screen name="listings/[id]" options={{ title: t('listing.detailsTitle') }} />
          <Stack.Screen name="listings/index" options={{ title: t('myListings.title') }} />
          <Stack.Screen name="vendor/hours" options={{ title: t('openingHours.title') }} />
          <Stack.Screen name="vendor/ratings" options={{ title: t('rating.myTitle') }} />
          <Stack.Screen name="vendor/orders" options={{ title: t('tabs.orders') }} />
          <Stack.Screen name="vendor/branches" options={{ title: t('shopMenu.branches') }} />
          <Stack.Screen name="offers/[id]" options={{ title: t('offers.detailsTitle') }} />
          <Stack.Screen name="reservations/[id]" options={{ title: t('reservation.title') }} />
          <Stack.Screen name="reservations/index" options={{ title: t('profile.active') }} />
          <Stack.Screen name="profile" options={{ title: t('profile.edit') }} />
          <Stack.Screen name="impact" options={{ title: t('impact.title') }} />
          <Stack.Screen name="pay/[id]" options={{ title: t('payment.title') }} />
          <Stack.Screen name="assistant" options={{ title: t('assistant.title') }} />
        </Stack>
        {/* D-134: the bottom tab bar of each role. */}
        <TabBar />
        <StatusBar style="dark" />
      </View>
    </LocaleProvider>
  );
}

// D-134: the mockups' fonts; the app waits for them (a blank cream screen for a moment) so text never jumps.
const FONTS = {
  BalooBhaijaan2_400Regular,
  BalooBhaijaan2_500Medium,
  BalooBhaijaan2_600SemiBold,
  BalooBhaijaan2_700Bold,
  BalooBhaijaan2_800ExtraBold,
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  Figtree_800ExtraBold,
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  // If a font cannot be loaded the app still opens, with the phone's font.
  if (!fontsLoaded && fontError === null) return <View style={styles.root} />;
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <Navigator />
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
