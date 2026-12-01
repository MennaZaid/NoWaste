// US-44 (FR-TGI-07): opens the impact numbers from the vendor, partner and administrator homes. Customers open them
// from the profile menu (ProfileMenu). D-134: shown as one of the mockups' menu rows.
import { useRouter, type Href } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MenuGroup, MenuRow } from './MenuRow';

export function ImpactButton() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <MenuGroup>
      <MenuRow
        testID="home-impact"
        icon="barChart"
        label={t('impact.open')}
        onPress={() => {
          router.push('/impact' as Href);
        }}
      />
    </MenuGroup>
  );
}
