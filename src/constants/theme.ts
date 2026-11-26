/**
 * MayapurBazaar Design System Tokens
 *
 * Preserves the established MayapurBazaar warm yellow + charcoal + ivory brand identity,
 * refined with softer, muted low-saturation yellow accents for an editorial e-commerce feel.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#111827',
    background: '#FFFFFF',
    backgroundElement: '#F8FAFC',
    backgroundSelected: '#FFF3C9',
    textSecondary: '#64748B',
  },
  dark: {
    text: '#FFFFFF',
    background: '#111827',
    backgroundElement: '#1F2937',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/**
 * Each DM Sans weight is registered under its own family name via @expo-google-fonts/dm-sans.
 * Set `fontFamily` directly to the matching face (`fontWeight` does not switch faces on Android).
 */
export const fonts = {
  regular: 'DMSans_400Regular',
  medium: 'DMSans_500Medium',
  semibold: 'DMSans_600SemiBold',
  bold: 'DMSans_700Bold',
  extrabold: 'DMSans_800ExtraBold',
} as const;

export const Fonts = Platform.select({
  ios: {
    sans: fonts.regular,
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: fonts.regular,
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: fonts.regular,
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

/**
 * MayapurBazaar Color Tokens
 *
 * Refined warm muted yellows (`#F5D978`, `#F8E6A3`, `#FFF3C9`, `#FFF9E8`) paired with
 * deep charcoal (`#111827`), high-contrast warm amber ink (`#78530A`), and crisp surfaces.
 */
export const colors = {
  // Primary brand yellows (muted, warm, low-saturation)
  primary: '#F5D978',
  primaryDark: '#D4A72C',
  primaryInk: '#78530A',
  brightYellow: '#F8E6A3',
  softYellow: '#FFF3C9',
  cream: '#FFF9E8',
  warmBackground: '#FFF9E8',
  welcomeSoft: '#FFF3C9',
  iconBadge: '#F8E6A3',
  drawer: '#F5D978',

  // Semantic accent aliases
  accent: '#F5D978',
  accentMuted: '#F8E6A3',
  accentSoft: '#FFF3C9',

  // Neutrals & surfaces
  ink: '#111827',
  background: '#FFFFFF',
  surface: '#FFFFFF',
  surfaceWarm: '#FFF9E8',
  surfaceHighlight: '#FFF3C9',
  surfaceMuted: '#FAF9F5',
  softBackground: '#F8FAFC',
  white: '#FFFFFF',
  text: '#111827',
  textSecondary: '#64748B',
  welcomeMuted: '#64748B',
  textOnPrimary: '#111827',
  textOnPrimaryMuted: 'rgba(17, 24, 39, 0.72)',
  iconSurface: '#111827',

  // Borders
  border: '#E5E7EB',
  borderWarm: '#EFE4C3',
  borderSubtle: '#F1EFEA',

  // Semantic statuses (kept strictly for semantic states)
  success: '#16A34A',
  successSoft: '#ECFDF3',
  warning: '#D97706',
  danger: '#DC2626',
  dangerSoft: '#FEF2F2',
} as const;

export const headerGradient = ['#F8E6A3', '#F5D978', '#F8E6A3'] as const;

export const fontFamily = fonts.regular;

export const homeLayout = {
  maxWidth: 480,
  gutter: 16,
} as const;

/** Shared layout spacing scale. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Refined corner radius scale (clean curves without over-rounding). */
export const radii = {
  xs: 8,
  sm: 12,
  md: 16,
  lg: 18,
  sheet: 24,
  pill: 28,
} as const;

export const control = {
  button: 50,
  input: 46,
  icon: 44,
  chip: 36,
  touch: 44,
} as const;

/** Standardized icon dimensions across navigation, inputs, cards, and indicators. */
export const iconSizes = {
  nav: 22,
  sidebar: 20,
  input: 18,
  action: 20,
  indicator: 16,
} as const;

export const typeScale = {
  display: { size: 28, line: 34 },
  title: { size: 24, line: 30 },
  heading: { size: 18, line: 24 },
  productTitle: { size: 15, line: 20 },
  body: { size: 14, line: 20 },
  label: { size: 14, line: 20 },
  supporting: { size: 13, line: 18 },
  caption: { size: 12, line: 16 },
  micro: { size: 11, line: 14 },
} as const;

export const typography = {
  screenTitle: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.3,
    color: colors.text,
  },
  sectionHeading: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.2,
    color: colors.text,
  },
  productTitle: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  productTitleCompact: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  supporting: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  caption: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
    color: colors.textSecondary,
  },
  button: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  micro: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: colors.textSecondary,
  },
} as const;

export const motion = {
  press: 120,
  enter: 220,
  expand: 260,
  sheet: 280,
} as const;

export const shadow = {
  card: {
    shadowColor: '#111827',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  soft: {
    shadowColor: '#111827',
    shadowOpacity: 0.035,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  fab: {
    shadowColor: '#111827',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
} as const;
