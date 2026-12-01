// The official NoWaste logo, shown unchanged at its original proportions. D-134: assets/logo-transparent.png is
// assets/logo.png with the green square around the mark made transparent, so it sits on cream or green.
import { Image, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';

const LOGO_ASPECT_RATIO = 322 / 313; // width / height of assets/logo-transparent.png

export function Logo({ width }: { width: number }) {
  const { t } = useTranslation();
  return (
    <Image
      source={require('../../assets/logo-transparent.png')}
      style={[styles.logo, { width, height: width / LOGO_ASPECT_RATIO }]}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel={t('app.logoLabel')}
    />
  );
}

const styles = StyleSheet.create({
  logo: {
    alignSelf: 'center',
  },
});
