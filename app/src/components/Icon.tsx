// D-134: the outline icons of the mockups (Feather, plus a few MaterialCommunityIcons), always decorative: the text
// beside an icon carries the meaning, so screen readers skip the icon. Icons that point a way are mirrored in Arabic.
import Feather from '@expo/vector-icons/Feather';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLanguage } from '@/i18n/LanguageProvider';
import { colors, type ColorName } from '@/theme';

const COMMUNITY = {
  store: 'storefront-outline',
  moon: 'moon-waning-crescent',
  heartHand: 'hand-heart-outline',
  leafy: 'sprout-outline',
  shield: 'shield-check-outline',
  bread: 'bread-slice-outline',
  pot: 'pot-steam-outline',
  apple: 'food-apple-outline',
  egg: 'egg-outline',
  fish: 'food-drumstick-outline',
  box: 'package-variant-closed',
  sparkles: 'creation-outline',
  flag: 'flag-outline',
  bagAlert: 'shopping-outline',
  building: 'office-building-outline',
} as const;

const FEATHER = {
  map: 'map',
  bag: 'shopping-bag',
  chat: 'message-square',
  user: 'user',
  home: 'home',
  list: 'list',
  receipt: 'file-text',
  barChart: 'bar-chart-2',
  settings: 'settings',
  clipboard: 'clipboard',
  bell: 'bell',
  star: 'star',
  clock: 'clock',
  check: 'check-circle',
  checkSmall: 'check',
  chevron: 'chevron-right',
  chevronDown: 'chevron-down',
  plus: 'plus',
  logOut: 'log-out',
  lock: 'lock',
  globe: 'globe',
  alert: 'alert-triangle',
  users: 'users',
  send: 'send',
  camera: 'camera',
  image: 'image',
  mapPin: 'map-pin',
  x: 'x',
  gift: 'gift',
  trash: 'trash-2',
} as const;

export type IconName = keyof typeof COMMUNITY | keyof typeof FEATHER;

const MIRRORED: readonly IconName[] = ['chevron', 'logOut', 'send'];

export function Icon({
  name,
  size = 22,
  color = 'primary',
}: {
  name: IconName;
  size?: number;
  color?: ColorName;
}) {
  const { direction } = useLanguage();
  const style = MIRRORED.includes(name) && direction === 'rtl' ? { transform: [{ scaleX: -1 }] } : undefined;
  const common = {
    size,
    color: colors[color],
    style,
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants' as const,
  };
  if (name in COMMUNITY) {
    return <MaterialCommunityIcons name={COMMUNITY[name as keyof typeof COMMUNITY]} {...common} />;
  }
  return <Feather name={FEATHER[name as keyof typeof FEATHER]} {...common} />;
}

/** D-134: the decorative icon of each food category (filters and forms), as in the mockups. */
export const FOOD_ICONS: Partial<Record<string, IconName>> = {
  bread_and_baked_goods: 'bread',
  cooked_meals: 'pot',
  fruit_and_vegetables: 'apple',
  dairy_and_eggs: 'egg',
  meat_poultry_and_fish: 'fish',
  packaged_and_dry_food: 'box',
};

/** D-134: the decorative icon of each sign-up role and partner type. */
export const ROLE_ICONS: Partial<Record<string, IconName>> = {
  consumer: 'user',
  vendor: 'store',
  partner: 'heartHand',
  admin: 'shield',
  charity: 'heartHand',
  composting: 'leafy',
  other: 'building',
};
