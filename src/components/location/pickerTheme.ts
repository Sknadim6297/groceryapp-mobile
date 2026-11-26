import { colors } from '@/constants/theme';

/**
 * Delivery picker palette — follows the app's brand (Mayapur yellow), not a one-off green.
 * - `brand`: fills (header, pin, primary button). Always pair with `onBrand` for text/icons.
 * - `brandInk`: the darkened brand for small text/icons on white (readable at 11–14px).
 * - `success`: only for genuinely positive states such as a good GPS fix.
 */
export const picker = {
  brand: colors.primary,
  onBrand: colors.textOnPrimary,
  brandInk: colors.primaryInk,
  soft: colors.softYellow,
  softBorder: colors.iconBadge,
  success: colors.success,
  warnBg: '#FFF7ED',
  warnBorder: '#FDBA74',
  warnText: '#9A3412',
  dangerBg: '#FEF2F2',
} as const;
