// NoWaste visual identity. D-134 (Maryam, 2026-12-01): the warm cream, deep green and orange look of the design
// mockups. The green is the background colour of the official logo (assets/logo.png).
// Every text colour is paired with the backgrounds it is used on; NFR-07b requires a contrast ratio of at least 4.5:1,
// and app/__tests__/theme.test.ts checks each pair in `textColorPairs`. So the orange that carries white text (cta)
// is a deeper orange than the mockups' #FF7A00 (2.6:1 with white); the bright orange is only used without text (pin).

export const colors = {
  primary: '#2E5E2E',
  primaryPressed: '#234A23',
  onPrimary: '#FFFFFF',
  onPrimaryMuted: '#DCEBD3',
  background: '#F8EBCF',
  surface: '#FFFFFF',
  // Selected cards, the light-green notes and the pressed state of light buttons.
  accent: '#E4F0DC',
  text: '#2B2B26',
  textMuted: '#625C50',
  // Dark enough for 4.5:1 also on the red background of an invalid field.
  placeholder: '#6A6457',
  border: '#E6D8BC',
  error: '#B42318',
  errorBackground: '#FDECEA',
  success: '#2E5E2E',
  // Decorative only (never used for text): the light leaf green of the logo.
  leaf: '#6BAF5B',
  // D-96: a button that can no longer be pressed (for example "I'm on my way" after the one check-in) is grey.
  disabled: '#E8E2D6',
  // US-40 (D-129): the amber of rating stars and of "★ 4.3 (12)"; the star shape and the text carry the meaning too.
  rating: '#B54700',
  // D-134: the orange of the main actions (Log in, Sign up, Save, Reserve) and of the language pill.
  cta: '#BD5800',
  ctaPressed: '#9C4800',
  onCta: '#FFFFFF',
  // D-134: the soft orange of icon tiles and the light orange of "N left" text; decorative fills only.
  ctaSoft: '#F7E1C6',
  // D-134: the bright orange of map pins and other marks that carry no text.
  pin: '#F57C00',
} as const;

export type ColorName = keyof typeof colors;

/** Text colour / background colour pairs that appear in the app. */
export const textColorPairs: readonly [foreground: ColorName, background: ColorName][] = [
  ['text', 'background'],
  ['textMuted', 'disabled'],
  ['text', 'surface'],
  ['text', 'accent'],
  // Typed text and notice messages inside an invalid field or an error notice.
  ['text', 'errorBackground'],
  ['textMuted', 'background'],
  ['textMuted', 'surface'],
  // Password rules title on the light-green rules box.
  ['textMuted', 'accent'],
  ['placeholder', 'surface'],
  // Placeholder of an empty field that is marked invalid.
  ['placeholder', 'errorBackground'],
  ['onPrimary', 'primary'],
  ['onPrimary', 'primaryPressed'],
  ['onPrimaryMuted', 'primary'],
  ['primary', 'background'],
  ['primary', 'surface'],
  ['primary', 'accent'],
  // Show/Hide in an invalid password field and the "Reset password" link in the error notice.
  ['primary', 'errorBackground'],
  // The white "!" mark next to each error message.
  ['onPrimary', 'error'],
  ['error', 'surface'],
  ['error', 'background'],
  ['error', 'errorBackground'],
  // A password rule that is not met after a failed submit.
  ['error', 'accent'],
  // D-129: the stars and the average rating on cards, the offer page and the Ramadan-highlighted row.
  ['rating', 'surface'],
  ['rating', 'background'],
  ['rating', 'accent'],
  // D-134: white text on the orange buttons and language pill; orange text ("2 left") only on white cards (on the
  // cream background it would be 3.9:1, so links on cream stay green).
  ['onCta', 'cta'],
  ['onCta', 'ctaPressed'],
  ['cta', 'surface'],
  // D-134: dark text on the soft orange tiles.
  ['text', 'ctaSoft'],
];

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/**
 * D-134: the fonts of the mockups, loaded in app/_layout.tsx. Headings use Baloo Bhaijaan 2 (rounded, with Arabic
 * letters); English body text uses Figtree; Arabic body text uses Baloo Bhaijaan 2 too, since Figtree has no Arabic.
 */
export const fonts = {
  display: {
    400: 'BalooBhaijaan2_400Regular',
    500: 'BalooBhaijaan2_500Medium',
    600: 'BalooBhaijaan2_600SemiBold',
    700: 'BalooBhaijaan2_700Bold',
    800: 'BalooBhaijaan2_800ExtraBold',
  },
  body: {
    400: 'Figtree_400Regular',
    500: 'Figtree_500Medium',
    600: 'Figtree_600SemiBold',
    700: 'Figtree_700Bold',
    800: 'Figtree_800ExtraBold',
  },
} as const;

export type FontWeight = 400 | 500 | 600 | 700 | 800;

export const typography = {
  title: { fontSize: 32, fontWeight: '800', family: 'display', weight: 800 },
  heading: { fontSize: 22, fontWeight: '700', family: 'display', weight: 700 },
  body: { fontSize: 16, fontWeight: '400', family: 'body', weight: 400 },
  label: { fontSize: 15, fontWeight: '600', family: 'body', weight: 600 },
  caption: { fontSize: 14, fontWeight: '400', family: 'body', weight: 400 },
} as const;

export type TextVariant = keyof typeof typography;

/** D-134: the font file for a family and weight; Arabic always uses the display family (it has Arabic letters). */
export function fontFor(family: 'display' | 'body', weight: FontWeight, language: 'ar' | 'en'): string {
  return (language === 'ar' ? fonts.display : fonts[family])[weight];
}

/** D-134: the soft shadow of the white cards in the mockups. */
export const cardShadow = {
  shadowColor: '#5A4A2A',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
} as const;

/** Minimum touch target size (pixels) for buttons and inputs. */
export const minTouchSize = 48;
