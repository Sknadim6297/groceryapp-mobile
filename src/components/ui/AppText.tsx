import { Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

import { colors, fonts, typography } from '@/constants/theme';

export type AppTextVariant = keyof typeof typography;

export type AppTextWeight = keyof typeof fonts;

type AppTextProps = TextProps & {
  variant?: AppTextVariant;
  weight?: AppTextWeight;
  color?: string;
  align?: TextStyle['textAlign'];
  style?: StyleProp<TextStyle>;
};

const MAX_FONT_MULTIPLIER: Record<AppTextVariant, number> = {
  screenTitle: 1.2,
  sectionHeading: 1.25,
  productTitle: 1.25,
  productTitleCompact: 1.2,
  body: 1.35,
  supporting: 1.3,
  caption: 1.25,
  button: 1.2,
  micro: 1.2,
};

/**
 * Shared DM Sans typography primitive with accessible dynamic scaling bounds.
 * Native OS font fallback handles Bengali / Devanagari glyphs cleanly when a character
 * is outside DM Sans coverage.
 */
export function AppText({
  variant = 'body',
  weight,
  color,
  align,
  style,
  maxFontSizeMultiplier,
  ...rest
}: AppTextProps) {
  const token = typography[variant];
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? MAX_FONT_MULTIPLIER[variant]}
      style={[
        token,
        weight ? { fontFamily: fonts[weight] } : null,
        color ? { color } : null,
        align ? { textAlign: align } : null,
        style,
      ]}
      {...rest}
    />
  );
}

export const textColors = {
  primary: colors.text,
  secondary: colors.textSecondary,
  brandInk: colors.primaryInk,
  inverse: colors.white,
  danger: colors.danger,
  success: colors.success,
} as const;
